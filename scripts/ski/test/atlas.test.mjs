// Checks on the generated, committed src/data/ski/atlas.json.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { toRoman } from '../stats.mjs';
import { LABEL_SIDES } from '../config.mjs';

const raw = fs.readFileSync('src/data/ski/atlas.json', 'utf8');
const atlas = JSON.parse(raw);
const maps = [...atlas.regions.flatMap(r => r.panels), atlas.overview, atlas.detail];
const detailRegions = atlas.regions.filter(r => atlas.detail.regions.includes(r.id));

test('regions have stable unique ids and are numbered by days, then descent', () => {
  assert.ok(atlas.regions.length > 0);
  assert.equal(new Set(atlas.regions.map(r => r.id)).size, atlas.regions.length);
  for (const [i, r] of atlas.regions.entries()) {
    assert.equal(r.numeral, toRoman(i + 1));
    if (!i) continue;
    const prev = atlas.regions[i - 1].stats;
    assert.ok(prev.days > r.stats.days || (prev.days === r.stats.days && prev.descent >= r.stats.descent), r.id);
  }
});

test('each visited region has complete statistics', () => {
  for (const { id, stats: s } of atlas.regions) {
    assert.ok(Number.isInteger(s.days) && s.days > 0, id);
    assert.ok(Number.isInteger(s.runs) && s.runs >= 0, id);
    assert.ok(Number.isInteger(s.distance) && s.distance > 0, id);
    assert.ok(Number.isInteger(s.descent) && s.descent >= 0, id);
    assert.ok(Number.isFinite(s.highest) && s.highest > 0, id);
  }
});

function assertTotals(totals, regions) {
  assert.equal(totals.regions, regions.length);
  assert.equal(totals.resorts, new Set(regions.flatMap(r => r.resorts)).size);
  assert.equal(totals.highest, Math.max(...regions.map(r => r.stats.highest)));
  // A skier can visit multiple regions on the same day. Totals are rounded per region.
  assert.ok(Number.isInteger(totals.days));
  assert.ok(totals.days >= Math.max(...regions.map(r => r.stats.days)));
  assert.ok(totals.days <= regions.reduce((n, r) => n + r.stats.days, 0));
  for (const field of ['distance', 'descent']) {
    const sum = regions.reduce((n, r) => n + r.stats[field], 0);
    assert.ok(Number.isInteger(totals[field]), field);
    assert.ok(Math.abs(totals[field] - sum) <= regions.length / 2, field);
  }
}

test('totals agree with the current regions', () => {
  assertTotals(atlas.totals, atlas.regions);
});

test('Western Swiss Alps totals cover only the regions on the detail map', () => {
  assert.equal(detailRegions.length, atlas.detail.regions.length);
  assertTotals(atlas.detail.totals, detailRegions);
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

test('phone tracks preserve the viewBox and sorted run and lift paths without ink filters', () => {
  const layers = svg => [...svg.matchAll(/<g class="(runs|lifts)">([\s\S]*?)<\/g>/g)]
    .map(([, name, group]) => [name, [...group.matchAll(/<path d="([^"]+)"/g)].map(m => m[1])]);
  for (const m of maps) {
    assert.match(m.tracksPhone, /\.tracks-m\.svg$/);
    const desk = fs.readFileSync(`public${m.tracks}`, 'utf8');
    const phone = fs.readFileSync(`public${m.tracksPhone}`, 'utf8');
    const viewBox = `viewBox="0 0 ${m.w} ${m.h}"`;
    assert.ok(desk.includes(viewBox) && phone.includes(viewBox), m.tracks);
    const groups = layers(desk);
    assert.deepEqual(groups.map(([name]) => name), ['lifts', 'runs'], m.tracks);
    for (const [name, paths] of groups) {
      if (name === 'runs') assert.ok(paths.length > 0, m.tracks);
      assert.deepEqual(paths, [...paths].sort(), m.tracks);
    }
    assert.deepEqual(layers(phone), groups, m.tracksPhone);
    for (const [file, svg] of [[m.tracks, desk], [m.tracksPhone, phone]]) {
      assert.doesNotMatch(svg, /\bfilter\b/i, file);
      assert.match(svg, /vector-effect:\s*non-scaling-stroke/, file);
      const opacity = Number(svg.match(/\.runs\s+path\s*\{[^}]*stroke-opacity:\s*([\d.]+)/)?.[1]);
      assert.ok(opacity > 0 && opacity < 1, file);
    }
    assert.match(phone, /\.runs path\{[^}]*stroke-width:clamp\(/, m.tracksPhone);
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

test('detail map of the western Swiss cluster: files, every resort of its regions, labels that do not collide', async () => {
  const { labelBox } = await import('../../../src/lib/atlas/labels.mjs');
  const d = atlas.detail;
  assert.ok(d && d.w > 400 && d.h > 400, d && `${d.w}x${d.h}`);
  for (const f of [d.terrain, d.tracks]) assert.ok(fs.statSync(`public${f}`).size > 0, f);
  assert.ok(fs.statSync(`public${d.terrain}`).size < 1.5e6, 'terrain size');
  const want = detailRegions.flatMap(r => r.resorts).sort();
  assert.deepEqual(d.resorts.map(r => r.name).sort(), want);
  assert.ok(!d.regions.includes('praettigau') && !d.regions.includes('innsbruck') && !d.regions.includes('trois-vallees'));
  for (const r of d.resorts) assert.ok(r.x >= 0 && r.x <= d.w && r.y >= 0 && r.y <= d.h, r.name);
  const shown = d.resorts.filter(r => r.side);
  assert.ok(shown.length >= 8, `only ${shown.length} labels shown`);
  const boxes = shown.map(r => labelBox(r, d.labelPxPerUnit, r.side));
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], b = boxes[j];
    assert.ok(!(a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1), `${shown[i].name} / ${shown[j].name}`);
  }
  const box = atlas.overview.detailBox;
  assert.ok(box.w > 0 && box.h > 0 && box.x >= 0 && box.x + box.w <= atlas.overview.w);
});

test('every map has a lighter phone terrain with fewer contours', () => {
  for (const m of maps) {
    const desk = fs.readFileSync(`public${m.terrain}`, 'utf8'), phone = fs.readFileSync(`public${m.terrainPhone}`, 'utf8');
    const len = s => s.match(/<path d="([^"]*)"/)[1].length;
    assert.ok(len(phone) < len(desk) * 0.7, `${m.terrainPhone}: ${len(phone)} vs ${len(desk)}`);
  }
});

test('detail map names some resorts on phones too, without collisions', async () => {
  const { labelBox } = await import('../../../src/lib/atlas/labels.mjs');
  const d = atlas.detail;
  const shown = d.resorts.filter(r => r.phoneSide);
  assert.ok(shown.length >= 5, `${shown.length}`);
  const boxes = shown.map(r => labelBox(r, d.phonePxPerUnit, r.phoneSide));
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], b = boxes[j];
    assert.ok(!(a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1), `${shown[i].name} / ${shown[j].name}`);
  }
});

test('every hand-set label side from config is used in atlas.json', () => {
  let used = 0;
  for (const r of atlas.regions) for (const p of r.panels) for (const m of [...p.peaks, ...p.resorts]) {
    if (!LABEL_SIDES[m.name]) continue;
    used++;
    assert.equal(m.side, LABEL_SIDES[m.name], `${r.id}: ${m.name}`);
  }
  assert.ok(used > 0);
});
