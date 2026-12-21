import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { searchResorts, largestResorts, fold } from '../../../src/lib/atlas/search.mjs';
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

test('largest resorts: twelve, most piste km first, the index left as it was', () => {
  const order = resorts.map(r => r.id);
  const top = largestResorts(resorts);
  assert.equal(top.length, 12);
  assert.equal(top[0].name, 'Dolomiti Superski');
  const kms = top.map(r => Object.values(r.km).reduce((a, b) => a + b, 0));
  for (let i = 1; i < kms.length; i++) assert.ok(kms[i] <= kms[i - 1], `${top[i].name} is larger than ${top[i - 1].name}`);
  assert.deepEqual(resorts.map(r => r.id), order);
  const tie = [{ name: 'B', km: { easy: 5 } }, { name: 'C', km: { easy: 9 } }, { name: 'A', km: { easy: 2, advanced: 3 } }];
  assert.deepEqual(largestResorts(tie, 3).map(r => r.name), ['C', 'A', 'B'], 'ties by name');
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

// ---- ranking: whole areas over single lifts, exact and prefix name matches over substrings ----
const area = (name, km, extra = {}) => ({ name, km: { easy: km }, ...extra });
test('a whole ski area beats a single lift that has the query in its name', () => {
  const r = [area('Bündalift – Davos', 1.6, { locality: 'Davos Dorf' }), area('Parsenn', 81, { locality: 'Davos Dorf' })];
  assert.equal(searchResorts(r, 'davos')[0].name, 'Parsenn');
});
test('at equal size an exact name beats a prefix, and a prefix beats a substring', () => {
  const r = [area('Petit Chamonix', 5), area('Chamonix Sud', 5), area('Chamonix', 5)];
  assert.deepEqual(searchResorts(r, 'chamonix').map(x => x.name), ['Chamonix', 'Chamonix Sud', 'Petit Chamonix']);
});
test('a big area beats a small one with the same kind of match', () => {
  const r = [area('Petit Chamonix', 5), area('Brévent/Flégère (Chamonix)', 41.7)];
  assert.equal(searchResorts(r, 'chamonix')[0].name, 'Brévent/Flégère (Chamonix)');
});
test('every locality an area spans is searchable, by prefix, with or without the umlaut', () => {
  const r = [area('KitzSki', 206, { locality: 'Kitzbuhel', near: ['Jochberg', 'Reith bei Kitzbühel'] }), area('Jochberg Lift', 0.4)];
  for (const q of ['Kitzb', 'kitzbuhel', 'Kitzbühel', 'kitzbuehel', 'reith bei']) assert.equal(searchResorts(r, q)[0]?.name, 'KitzSki', q);
  assert.equal(searchResorts(r, 'jochberg')[0].name, 'KitzSki', 'big area found by a secondary locality beats a tiny namesake lift');
});

// ---- the four queries reported on the live site, against the committed index ----
test('Davos puts a Davos ski area first, not the Bündalift', () => {
  const top = searchResorts(resorts, 'Davos');
  assert.match(top[0].name, /^(Parsenn|Jakobshorn)$/);
  const at = n => top.findIndex(r => r.name === n);
  assert.ok(at('Bündalift – Davos') > at('Parsenn') && at('Bündalift – Davos') > at('Jakobshorn'));
});
test('Chamonix puts a Chamonix ski area first, not Petit Chamonix in Quebec', () => {
  const top = searchResorts(resorts, 'Chamonix');
  assert.equal(top[0].name, 'Brévent/Flégère (Chamonix)');
  assert.ok(top.slice(0, 4).some(r => r.name === 'Les Grands Montets'));
});
test('Kitzb, Kitzbuhel and Kitzbühel find KitzSki', () => {
  for (const q of ['Kitzb', 'Kitzbuhel', 'Kitzbühel']) assert.equal(searchResorts(resorts, q)[0]?.name, 'KitzSki', q);
});
test('St. Anton finds St. Anton and labels it with its own village', () => {
  const top = searchResorts(resorts, 'St. Anton')[0];
  assert.equal(top.name, 'St. Anton/St. Christoph/Stuben');
  assert.equal(top.locality, 'St Anton am Arlberg');
  assert.equal(top.region, 'Tyrol');
  assert.ok(!resorts.some(r => r.locality === 'Grechanaya Balka'), 'no Arlberg area is labelled with the stray place');
});
