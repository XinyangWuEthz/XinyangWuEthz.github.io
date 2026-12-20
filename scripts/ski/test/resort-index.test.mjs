import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { latinName } from '../../../src/lib/atlas/names.mjs';
import { queryBox, indexEntry, buildIndex } from '../resort-index.mjs';

const fixture = JSON.parse(fs.readFileSync(new URL('./fixtures/ski-areas-small.geojson', import.meta.url), 'utf8'));
const byId = id => fixture.features.find(f => f.properties.id === id);
const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} vs ${b}`);
const M_LAT = 111320;

test('latinName picks the first Latin part', () => {
  assert.equal(latinName('白馬八方尾根, Hakuba Happo One'), 'Hakuba Happo One');
  assert.equal(latinName('Méribel'), 'Méribel');
  assert.equal(latinName('圣洁摇篮山滑雪场'), null);
});

test('queryBox of a polygon is its bbox plus 2 km', () => {
  const b = queryBox(byId('poly1'));
  const cy = 45.4;
  near(b.s, 45.35 - 2000 / M_LAT);
  near(b.n, 45.45 + 2000 / M_LAT);
  near(b.w, 6.5 - 2000 / (M_LAT * Math.cos(cy * Math.PI / 180)), 1e-6);
  near(b.e, 6.6 + 2000 / (M_LAT * Math.cos(cy * Math.PI / 180)), 1e-6);
});

test('queryBox of a point with a hint is a square of the hint diagonal plus 2 km', () => {
  const b = queryBox(byId('pt-hint'));
  // hypot(3000, 4000) = 5000 side, + 2 km each side = 9 km north-south
  near(b.n - b.s, 9000 / M_LAT, 1e-9);
  near((b.n + b.s) / 2, 47, 1e-9);
  near((b.e + b.w) / 2, 10, 1e-9);
});

test('queryBox of a point without a hint is 10 km + 4 km', () => {
  const b = queryBox(byId('pt-nohint'));
  near(b.n - b.s, 14000 / M_LAT, 1e-9);
  near((b.n + b.s) / 2, 46.5, 1e-9);
});

test('queryBox caps each side at 40 km around the centre', () => {
  const big = { geometry: { type: 'Polygon', coordinates: [[[0, 45], [1.5, 45], [1.5, 46], [0, 46], [0, 45]]] }, properties: {} };
  const b = queryBox(big);
  near(b.n - b.s, 40000 / M_LAT, 1e-9);
  near((b.n + b.s) / 2, 45.5, 1e-9);
  near((b.e - b.w) * M_LAT * Math.cos(45.5 * Math.PI / 180), 40000, 1e-3);
  near((b.e + b.w) / 2, 0.75, 1e-9);
});

test('buildIndex keeps operating downhill areas with stats and a Latin name', () => {
  const idx = buildIndex(fixture, '2026-12-20');
  assert.equal(idx.source, 'OpenSkiMap');
  assert.equal(idx.downloaded, '2026-12-20');
  assert.deepEqual(idx.resorts.map(r => r.name), ['Bare Point', 'Hakuba Happo One', 'Hinted Point', 'Méribel']);
});

test('buildIndex fails loudly on a short-id collision', () => {
  const dup = structuredClone(fixture);
  const a = dup.features.find(f => f.properties.id === 'pt-hint');
  const b = dup.features.find(f => f.properties.id === 'pt-nohint');
  a.properties.id = 'abcdefghij0001'; b.properties.id = 'abcdefghij0002';
  assert.throws(() => buildIndex(dup, '2026-12-20'), /collision/);
});

test('indexEntry rounds and locates the resort dot', () => {
  const e = indexEntry(byId('poly1'));
  assert.equal(e.id, 'poly1');  // shorter than 10 chars: kept whole
  assert.equal(e.name, 'Méribel');
  assert.equal(e.locality, 'Les Allues');
  assert.equal(e.region, 'Auvergne-Rhône-Alpes');
  assert.equal(e.country, 'France');
  assert.equal(e.conv, 'europe');
  assert.deepEqual(e.at, [6.55, 45.4]);
  assert.deepEqual(e.km, { easy: 10, intermediate: 20.1, advanced: 3, other: 9 });
  assert.equal(e.top, 2952);
  assert.equal(e.box.length, 4);
  for (const v of e.box) assert.equal(v, Math.round(v * 1000) / 1000);
  assert.ok(e.box[0] < e.box[2] && e.box[1] < e.box[3]);

  const p = indexEntry(byId('pt-hint'));
  assert.deepEqual(p.at, [10.0, 47.0]);
  assert.deepEqual(p.km, { novice: 1.3, freeride: 2.3 });
  assert.equal(p.top, 2151);
  assert.ok(!('locality' in p));
  assert.deepEqual(Object.keys(indexEntry(byId('pt-nohint')).km), ['easy']);

  assert.equal(indexEntry(byId('pt-nohint')).top, 1800);
});

test('committed resort index is within budget and well formed', () => {
  const file = new URL('../../../public/ski/make/resorts.json', import.meta.url).pathname;
  const raw = fs.readFileSync(file);
  assert.ok(raw.length <= 1024 * 1024, `size ${raw.length}`);
  const idx = JSON.parse(raw);
  assert.ok(idx.resorts.length >= 3300 && idx.resorts.length <= 4103, `count ${idx.resorts.length}`);
  for (const r of idx.resorts) {
    assert.equal(r.box.length, 4);
    assert.ok(r.box.every(Number.isFinite));
    assert.ok(r.box[0] < r.box[2] && r.box[1] < r.box[3], r.name);
  }
  assert.ok(idx.resorts.some(r => /Zermatt/.test(r.name)));
  assert.ok(idx.resorts.some(r => /Niseko United/.test(r.name)));
  assert.ok(zlib.gzipSync(raw).length <= 400 * 1024, 'gzipped size');
  assert.equal(new Set(idx.resorts.map(r => r.id)).size, idx.resorts.length, 'ids are unique');
  assert.ok(idx.resorts.every(r => r.id.length <= 10 && r.km && typeof r.km === 'object'));
});

test('piste km counts OpenSkiMap extreme and other runs too', () => {
  const f = structuredClone(byId('pt-nohint'));
  f.properties.statistics.runs.byActivity.downhill.byDifficulty = { other: { lengthInKm: 4.26 }, extreme: { lengthInKm: 0.9 } };
  const e = indexEntry(f);
  assert.deepEqual(e.km, { extreme: 0.9, other: 4.3 });
  assert.ok(Object.values(e.km).reduce((a, b) => a + b, 0) > 0, 'no "0 km of pistes" for such a resort');
});

// OpenSkiMap lists an area's places sorted by locality name, so the first one is not the area's own village.
const place = (locality, region, country = 'Austria') => ({ localized: { en: { country, region, locality } } });
const withPlaces = (name, places) => {
  const f = structuredClone(byId('poly1'));
  f.properties.name = name;
  f.properties.places = places;
  return f;
};

test('the label locality is the one that shares a word with the area name', () => {
  const e = indexEntry(withPlaces('St. Anton/St. Christoph/Stuben', [
    place('Grechanaya Balka', 'Vorarlberg'), place('Pettneu am Arlberg', 'Tyrol'), place('St Anton am Arlberg', 'Tyrol'),
    place(null, 'Tyrol'), place(null, 'Vorarlberg')]));
  assert.equal(e.locality, 'St Anton am Arlberg');
  assert.equal(e.region, 'Tyrol', 'region and country come from the chosen place');
  assert.equal(e.country, 'Austria');
  assert.deepEqual(e.near, ['Grechanaya Balka', 'Pettneu am Arlberg']);
});

test('otherwise the label is the locality other localities are named after', () => {
  const kitz = indexEntry(withPlaces('KitzSki', [place('Jochberg', 'Tyrol'), place('Kirchberg in Tirol', 'Tyrol'),
    place('Kitzbuhel', 'Tyrol'), place('Neukirchen', 'Salzburg'), place('Reith bei Kitzbühel', 'Tyrol')]));
  assert.equal(kitz.locality, 'Kitzbuhel');
  const parsenn = indexEntry(withPlaces('Parsenn', [place('Clavadel', 'Graubunden', 'Switzerland'),
    place('Davos Dorf', 'Graubunden', 'Switzerland'), place('Davos Platz', 'Graubunden', 'Switzerland'), place('Klosters', 'Graubunden', 'Switzerland')]));
  assert.equal(parsenn.locality, 'Davos Dorf');
  assert.deepEqual(parsenn.near, ['Clavadel', 'Davos Platz', 'Klosters']);
});

test('one place: its locality, and no near list', () => {
  const e = indexEntry(byId('poly1'));
  assert.equal(e.locality, 'Les Allues');
  assert.ok(!('near' in e));
});
