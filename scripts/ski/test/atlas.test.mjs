// Checks on the generated, committed src/data/ski/atlas.json.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const raw = fs.readFileSync('src/data/ski/atlas.json', 'utf8');
const atlas = JSON.parse(raw);

test('nine regions, ordered, numbered', () => {
  assert.equal(atlas.regions.length, 9);
  assert.equal(atlas.regions[0].id, 'mattertal-saastal');
  assert.equal(atlas.regions[0].numeral, 'I');
});

test('Region I matches the approved mockup figures', () => {
  const r = atlas.regions[0].stats;
  assert.equal(r.days, 12);
  assert.equal(r.descent, 74439);
});

test('totals', () => {
  assert.equal(atlas.totals.days, 40);
  assert.equal(atlas.totals.descent, 211405);
  assert.equal(atlas.totals.regions, 9);
});

test('altitude spikes removed', () => {
  const r = atlas.regions.find(r => r.id === 'trois-vallees');
  assert.ok(r.stats.highest < 3830, r.stats.highest);
});

test('no private detail', () => {
  const banned = new Set(['t', 'ts', 'time', 'date', 'speed', 'start', 'activityId']);
  JSON.parse(raw, (k, v) => {
    assert.ok(!banned.has(k), `key ${k}`);
    if (typeof v === 'number') assert.ok(v < 1e9, `number ${v}`);
    return v;
  });
});

test('every panel has a terrain file under 1.5 MB', () => {
  for (const r of atlas.regions) for (const p of r.panels) {
    assert.ok(fs.statSync(`public${p.terrain}`).size < 1.5e6, p.id);
  }
});

test('tracks live in per-panel files, not in the page data', () => {
  for (const r of atlas.regions) for (const p of r.panels) {
    assert.equal(p.runs, undefined, p.id);
    assert.ok(fs.statSync(`public${p.tracks}`).size > 0, p.id);
  }
});

test('track paths are in sorted order, not in the order they were skied', () => {
  for (const r of atlas.regions) for (const p of r.panels) {
    const ds = [...fs.readFileSync(`public${p.tracks}`, 'utf8').matchAll(/<path d="([^"]+)"/g)].map(m => m[1]);
    const runs = ds; // runs and lifts are each sorted inside their own group
    const groups = fs.readFileSync(`public${p.tracks}`, 'utf8').split(/<g class="(?:runs|lifts)"/).slice(1)
      .map(g => [...g.matchAll(/<path d="([^"]+)"/g)].map(m => m[1]));
    assert.ok(runs.length > 0, p.id);
    for (const g of groups) assert.deepEqual(g, [...g].sort(), p.id);
  }
});

test('overview: terrain, tracks and locator files, one numeral per region, every resort marked', () => {
  const o = atlas.overview;
  assert.ok(o.w > 500 && o.h > 300, `${o.w}x${o.h}`);
  for (const f of [o.terrain, o.tracks, o.locator]) assert.ok(fs.statSync(`public${f}`).size > 0, f);
  assert.ok(fs.statSync(`public${o.terrain}`).size < 1.5e6, 'terrain size');
  assert.deepEqual(o.regions.map(r => r.id).sort(), atlas.regions.map(r => r.id).sort());
  assert.equal(o.resorts.length, atlas.totals.resorts);
  for (const m of [...o.regions, ...o.resorts]) assert.ok(m.x >= 0 && m.x <= o.w && m.y >= 0 && m.y <= o.h, m.id ?? m.name);
});

test('overview numerals have a desktop and a phone position, each near its region', () => {
  for (const r of atlas.overview.regions) {
    for (const k of ['x', 'y', 'mx', 'my']) assert.equal(typeof r[k], 'number', `${r.id}.${k}`);
    assert.ok(Math.hypot(r.x - r.mx, r.y - r.my) < 120, r.id);
  }
});

test('overview names at least three towns for orientation', () => {
  assert.ok(atlas.overview.cities.length >= 3, atlas.overview.cities.map(c => c.name).join(' '));
});
