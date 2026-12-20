import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { searchResorts, fold } from '../../../src/lib/atlas/search.mjs';
import { overpass } from '../../../src/lib/atlas/overpass.mjs';

const { resorts } = JSON.parse(fs.readFileSync(new URL('../../../public/ski/make/resorts.json', import.meta.url), 'utf8'));

test('fold strips accents and case', () => assert.equal(fold('Méribel ÉCOLE'), 'meribel ecole'));
test('fold spells out letters that have no accent to strip', () => {
  assert.equal(fold('Beitostølen Æble Œuvre Straße Białka Đakovo'), 'beitostolen aeble oeuvre strasse bialka dakovo');
  assert.equal(fold('ØÆŒŁĐ'), 'oaeoeld');
});
test('beitostolen, grossarl and gubalowka find their resorts', () => {
  assert.match(searchResorts(resorts, 'beitostolen')[0]?.name ?? '', /^Beitostølen/);
  assert.match(searchResorts(resorts, 'grossarl')[0]?.name ?? '', /^Großarltal/);
  assert.ok(searchResorts(resorts, 'gubalowka').some(r => r.name === 'Gubałówka'));
  assert.ok(searchResorts(resorts, 'beitostølen').length, 'the original spelling still works');
});
test('meribel finds Méribel first', () => assert.equal(searchResorts(resorts, 'meribel')[0].name, 'Méribel'));
test('niseko includes Niseko United', () => assert.ok(searchResorts(resorts, 'niseko').some(r => r.name === 'Niseko United')));
test('trois vallees finds Les Trois Vallées', () => assert.equal(searchResorts(resorts, 'trois vallees')[0].name, 'Les Trois Vallées'));
test('zer ranks Zermatt first', () => assert.match(searchResorts(resorts, 'zer')[0].name, /^Zermatt/));
test('empty or blank query gives nothing', () => { assert.deepEqual(searchResorts(resorts, ''), []); assert.deepEqual(searchResorts(resorts, '  '), []); });
test('limit applies; locality and country match after names', () => {
  assert.equal(searchResorts(resorts, 'a', 5).length, 5);
  const r = [{ name: 'Alpha Peak', country: 'Zedland' }, { name: 'Zed Hill', country: 'Other' }];
  assert.deepEqual(searchResorts(r, 'zed').map(x => x.name), ['Zed Hill', 'Alpha Peak']);
});

const res = (status, body) => ({ ok: status >= 200 && status < 300, status, text: async () => body });

test('overpass retries 502, then HTML, then returns JSON, waiting 2s and 4s', async () => {
  const replies = [res(502, 'bad gateway'), res(200, '<html>busy</html>'), res(200, '{"elements":[1]}')];
  const sleeps = [];
  const out = await overpass('q', { fetch: async () => replies.shift(), sleep: async ms => { sleeps.push(ms); } });
  assert.deepEqual(out, { elements: [1] });
  assert.deepEqual(sleeps, [2000, 4000]);
});

test('overpass posts data=<query> with the given headers', async () => {
  let seen;
  await overpass('QQ', { headers: { 'User-Agent': 'x' }, fetch: async (url, init) => { seen = { url, init }; return res(200, '{}'); } });
  assert.equal(seen.init.method, 'POST');
  assert.equal(seen.init.body.get('data'), 'QQ');
  assert.equal(seen.init.headers['User-Agent'], 'x');
});

test('overpass throws the last error after three failures', async () => {
  const codes = [500, 503, 504];
  await assert.rejects(overpass('q', { attempts: 3, fetch: async () => res(codes.shift(), 'no'), sleep: async () => {} }), /504/);
});

test('overpass retries network errors', async () => {
  let n = 0;
  const out = await overpass('q', { fetch: async () => { if (n++ < 2) throw new Error('offline'); return res(200, '{"ok":1}'); }, sleep: async () => {} });
  assert.deepEqual(out, { ok: 1 });
});

// A fetch that never answers unless its signal aborts.
const hang = (_url, { signal }) => new Promise((_, rej) => signal.addEventListener('abort', () => rej(new Error('aborted'))));

test('overpass times out hanging connections and reports it', async () => {
  await assert.rejects(overpass('q', { fetch: hang, timeoutMs: 5, sleep: async () => {} }), /timed out/);
});

test('overpass retries after a timeout and returns the JSON', async () => {
  let n = 0;
  const out = await overpass('q', { timeoutMs: 5, sleep: async () => {}, fetch: (u, i) => n++ === 0 ? hang(u, i) : Promise.resolve(res(200, '{"a":1}')) });
  assert.deepEqual(out, { a: 1 });
});
