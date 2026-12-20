import test from 'node:test';
import assert from 'node:assert/strict';
import { overpass, ENDPOINTS } from '../../../src/lib/atlas/overpass.mjs';

const res = (status, body) => ({ ok: status >= 200 && status < 300, status, text: async () => body });
const never = () => new Promise(() => {});

test('ENDPOINTS are the planned mirrors, in order', () => {
  assert.deepEqual(ENDPOINTS, [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.openstreetmap.fr/api/interpreter',
    'https://overpass.private.coffee/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
  ]);
});

test('a timed-out first endpoint falls back to the second', async () => {
  const urls = [];
  const out = await overpass('q', {
    endpoints: ['http://a', 'http://b'], timeoutMs: 20, sleep: async () => {},
    fetch: (url) => { urls.push(url); return urls.length === 1 ? never() : Promise.resolve(res(200, '{"ok":1}')); },
  });
  assert.deepEqual(out, { ok: 1 });
  assert.deepEqual(urls, ['http://a', 'http://b']);
});

test('a runtime-error remark fails the attempt', async () => {
  const replies = [res(200, '{"elements":[],"remark":"runtime error: Query timed out"}'), res(200, '{"elements":[1]}')];
  const out = await overpass('q', { endpoints: ['http://a', 'http://b'], sleep: async () => {}, fetch: async () => replies.shift() });
  assert.deepEqual(out, { elements: [1] });
});

test('the remark appears in the final error', async () => {
  const bad = () => res(200, '{"remark":"runtime error: out of memory"}');
  await assert.rejects(overpass('q', { endpoints: ['http://a'], attempts: 2, sleep: async () => {}, fetch: async () => bad() }), /out of memory/);
});

test('an aborted signal rejects with AbortError and stops retrying', async () => {
  const ctl = new AbortController();
  let calls = 0;
  const p = overpass('q', { endpoints: ['http://a', 'http://b'], signal: ctl.signal, sleep: async () => {}, fetch: () => { calls++; return never(); } });
  setTimeout(() => ctl.abort(), 10);
  await assert.rejects(p, e => e.name === 'AbortError');
  assert.equal(calls, 1);
});

test('abort during the pause between attempts also rejects', async () => {
  const ctl = new AbortController();
  let calls = 0;
  const p = overpass('q', { endpoints: ['http://a'], attempts: 2, signal: ctl.signal, sleep: never, fetch: async () => { calls++; return res(500, 'x'); } });
  setTimeout(() => ctl.abort(), 10);
  await assert.rejects(p, e => e.name === 'AbortError');
  assert.equal(calls, 1);
});

test('an already aborted signal makes no request', async () => {
  const ctl = new AbortController(); ctl.abort();
  let calls = 0;
  await assert.rejects(overpass('q', { signal: ctl.signal, fetch: async () => { calls++; return res(200, '{}'); } }), e => e.name === 'AbortError');
  assert.equal(calls, 0);
});

test('a single endpoint overrides the list', async () => {
  const urls = [];
  await assert.rejects(overpass('q', {
    endpoint: 'http://dev', endpoints: ['http://a', 'http://b'], attempts: 3, sleep: async () => {},
    fetch: async url => { urls.push(url); return res(500, 'no'); },
  }));
  assert.deepEqual(urls, ['http://dev', 'http://dev', 'http://dev']);
});

test('by default every endpoint is tried once', async () => {
  const urls = [];
  await assert.rejects(overpass('q', { sleep: async () => {}, fetch: async url => { urls.push(url); return res(500, 'no'); } }));
  assert.deepEqual(urls, ENDPOINTS);
  assert.equal(urls.length, 4);
});

test('an explicit attempts count wins', async () => {
  let n = 0;
  await assert.rejects(overpass('q', { attempts: 2, sleep: async () => {}, fetch: async () => { n++; return res(500, 'no'); } }));
  assert.equal(n, 2);
});

test('onAnswer receives the URL that produced the JSON', async () => {
  const answered = [];
  let n = 0;
  await overpass('q', {
    endpoints: ['http://a', 'http://b'], sleep: async () => {}, onAnswer: u => answered.push(u),
    fetch: async () => res(n++ === 0 ? 500 : 200, n === 1 ? 'no' : '{"x":1}'),
  });
  assert.deepEqual(answered, ['http://b']);
});

test('a 200 HTML runtime-error page fails the attempt with a short tag-free snippet', async () => {
  const html = '<?xml version="1.0" encoding="UTF-8"?>\n<html><head><title>OSM3S Response</title></head><body>\n<p>The data included in this document is from www.openstreetmap.org.</p>\n<p><strong style="color:#FF0000">Error</strong>: runtime error: open64: 2 No such file or directory /opt/osm/db//osm3s_osm_base Unix_Socket::7 </p>\n</body></html>';
  await assert.rejects(overpass('q', { endpoints: ['http://a'], sleep: async () => {}, fetch: async () => res(200, html) }), e => {
    assert.match(e.message, /HTTP 200/);
    assert.doesNotMatch(e.message, /[<>]/);
    assert.ok(e.message.length < 'Overpass http://a: HTTP 200 '.length + 121);
    return true;
  });
  await assert.rejects(overpass('q', { endpoints: ['http://a'], sleep: async () => {}, fetch: async () => res(200, html.replace('The data included in this document is from www.openstreetmap.org.', '')) }), /runtime error/);
});
