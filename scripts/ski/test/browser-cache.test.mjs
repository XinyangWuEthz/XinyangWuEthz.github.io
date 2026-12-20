// The browser data layer: terrain tile timeouts (tiles.mjs) and Cache API expiry (cache.mjs).
// Node has no Cache API; a fake `caches` (an in-memory Map of Responses) stands in, restored after each test.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { fetchTiles } from '../../../src/lib/atlas/browser/tiles.mjs';
import { cached } from '../../../src/lib/atlas/browser/cache.mjs';

const had = Object.hasOwn(globalThis, 'caches'), saved = globalThis.caches;
afterEach(() => { if (had) globalThis.caches = saved; else delete globalThis.caches; });

function fakeCaches() {
  const store = new Map();
  globalThis.caches = {
    open: async () => ({
      match: async url => store.get(url)?.clone(),
      put: async (url, res) => { store.set(url, res); },
    }),
  };
  return store;
}
const urlFor = key => `/__ski-poster-cache/${encodeURIComponent(key)}`;
const DAY = 864e5;
const stored = (body, at) => new Response(body, { headers: { 'content-type': 'application/json', 'x-cached-at': String(at) } });

test('a terrain tile that never answers times out', async () => {
  let signal;
  const fetch = (url, init) => { signal = init?.signal; return new Promise(() => {}); };
  await assert.rejects(fetchTiles([{ z: 12, x: 2135, y: 1456 }], { timeoutMs: 20, fetch }),
    { message: 'terrain tile 12/2135/1456: timed out' });
  assert.ok(signal?.aborted, 'the request itself is aborted');
});

test('terrain tiles default to a 30 s timeout and skip open sea', async () => {
  const seen = [];
  const fetch = async (url, init) => { seen.push([url, init?.signal]); return new Response(null, { status: 404 }); };
  const out = await fetchTiles([{ z: 3, x: 1, y: 2 }, { z: 3, x: 1, y: 3 }], { fetch });
  assert.equal(out.size, 0);
  assert.deepEqual(seen.map(([u]) => u), [
    'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/3/1/2.png',
    'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/3/1/3.png',
  ]);
  assert.ok(seen.every(([, s]) => s instanceof AbortSignal && !s.aborted));
});

test('a failed tile stops the others from starting', async () => {
  let calls = 0;
  // the first tile fails; the rest are open sea and would each answer at once
  const fetch = async url => { calls++; return new Response('x', { status: url.endsWith('/5/0/0.png') ? 500 : 404 }); };
  const list = Array.from({ length: 40 }, (_, i) => ({ z: 5, x: i, y: 0 }));
  await assert.rejects(fetchTiles(list, { fetch }), /terrain tile 5\/0\/0: HTTP 500/);
  await new Promise(r => setTimeout(r, 10));
  assert.ok(calls <= 12, `${calls} of 40 tiles requested after the failure`);
});

test('cached stores ok responses with x-cached-at and serves them', async () => {
  const store = fakeCaches();
  let calls = 0;
  const producer = async () => { calls++; return new Response('{"a":1}', { headers: { 'content-type': 'application/json' } }); };
  const before = Date.now();
  assert.deepEqual(await (await cached('overpass:x', producer, { maxAgeMs: 30 * DAY })).json(), { a: 1 });
  const entry = store.get(urlFor('overpass:x'));
  const at = Number(entry.headers.get('x-cached-at'));
  assert.ok(at >= before && at <= Date.now(), 'stamped with the time it was stored');
  assert.equal(entry.headers.get('content-type'), 'application/json');
  assert.deepEqual(await (await cached('overpass:x', producer, { maxAgeMs: 30 * DAY })).json(), { a: 1 });
  assert.equal(calls, 1, 'the second call is a hit');
});

test('cached serves a fresh entry and refetches one older than maxAgeMs', async () => {
  const store = fakeCaches();
  let calls = 0;
  const producer = async () => { calls++; return new Response('"new"'); };
  store.set(urlFor('overpass:fresh'), stored('"fresh"', Date.now() - 29 * DAY));
  assert.equal(await (await cached('overpass:fresh', producer, { maxAgeMs: 30 * DAY })).json(), 'fresh');
  assert.equal(calls, 0);
  store.set(urlFor('overpass:old'), stored('"old"', Date.now() - 31 * DAY));
  assert.equal(await (await cached('overpass:old', producer, { maxAgeMs: 30 * DAY })).json(), 'new');
  assert.equal(calls, 1);
  assert.equal(await store.get(urlFor('overpass:old')).clone().json(), 'new', 'the entry is replaced');
  // an entry without a date (stored before expiry existed) counts as old
  store.set(urlFor('overpass:undated'), new Response('"undated"'));
  assert.equal(await (await cached('overpass:undated', producer, { maxAgeMs: 30 * DAY })).json(), 'new');
  // without maxAgeMs (terrain tiles) an entry never expires
  store.set(urlFor('tile:1/0/0'), stored('"tile"', 0));
  assert.equal(await (await cached('tile:1/0/0', producer)).json(), 'tile');
  assert.equal(calls, 2);
});

test('cached serves the stale entry when the refetch fails', async () => {
  const store = fakeCaches();
  store.set(urlFor('overpass:old'), stored('"old"', Date.now() - 31 * DAY));
  const res = await cached('overpass:old', async () => { throw new Error('offline'); }, { maxAgeMs: 30 * DAY });
  assert.equal(await res.json(), 'old');
  const res2 = await cached('overpass:old', async () => new Response('busy', { status: 503 }), { maxAgeMs: 30 * DAY });
  assert.equal(await res2.json(), 'old', 'a bad answer does not replace good data');
  // with nothing stored, the failure goes to the caller
  await assert.rejects(cached('overpass:none', async () => { throw new Error('offline'); }, { maxAgeMs: 30 * DAY }), /offline/);
});

test('cached calls the producer when the Cache API is missing', async () => {
  delete globalThis.caches;
  const res = await cached('overpass:x', async () => new Response('"direct"'), { maxAgeMs: DAY });
  assert.equal(await res.json(), 'direct');
});
