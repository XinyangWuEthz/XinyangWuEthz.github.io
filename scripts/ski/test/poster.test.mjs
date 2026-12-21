import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as poster from '../../../src/lib/atlas/poster.mjs';
const { groupPicks, posterStats, panelScale } = poster;
import { tilesFor } from '../../../src/lib/atlas/terrain.mjs';
import { layoutFor, planPoster, posterSvg, previewSvg, renamed, ridgeKey } from '../../../src/lib/atlas/browser/app.mjs';
import { orderDayPicks } from '../../../src/lib/atlas/browser/dayList.mjs';
import { pageFor } from '../../../src/lib/atlas/paper.mjs';
import { compactDay, prepareDay, panelNumbers } from '../../../src/lib/atlas/tracks.mjs';
import { skiPoints } from './ski-day.mjs';

const INDEX = JSON.parse(fs.readFileSync(new URL('../../../public/ski/make/resorts.json', import.meta.url), 'utf8'));
const list = Array.isArray(INDEX) ? INDEX : INDEX.resorts;
const real = name => list.find(e => e.name === name);
const zermatt = real('Zermatt - Breuil-Cervinia');
const saas = real('Saas Fee');
const valtournenche = real('Valtournenche');
const verbier = list.find(e => e.id === 'fa9477e20c');
const trois = real('Les Trois Vallées');
const courchevel = real('Courchevel');

function recording(resort, id = 1, shift = 0) {
  const [lon, lat] = resort.at;
  const points = skiPoints({ lon, lat }).map(p => ({ ...p, lat: lat + shift - (p.lat - lat) * 3.4 }));
  return compactDay(prepareDay({ id, date: `2026-02-0${id}`, resorts: [resort.id], points }));
}

test('a personal track fills half the local map without changing the public tile area, ridge key or totals', () => {
  const day = recording(saas);
  const [full] = planPoster([saas]).panels;
  const plan = planPoster([saas], [day]), [p] = plan.panels;
  const heightM = p.h * p.mPerUnit;
  assert.ok(heightM > 7400 && heightM < 7700, heightM);
  assert.ok(full.h * full.mPerUnit > 22000);
  assert.equal(p.key, full.key);
  assert.deepEqual(tilesFor(p.box, p.zoom), tilesFor(full.box, full.zoom));
  assert.deepEqual(panelNumbers([day], p, () => 1), panelNumbers([day], full, () => 1));
  const args = { plan, days: [day], title: 'Saas Fee', terrain: new Map(), pistes: new Map(), fonts: {} };
  for (const svg of [previewSvg(args), posterSvg(args)]) {
    assert.equal(svg.split(`viewBox="0 0 ${p.w} ${p.h}"`).length, 3, 'terrain and tracks use the same frame');
    assert.match(svg, />2 km<\/text>/);
    assert.match(svg, />1 day · [\d.\u2009]+ km · ↓ [\d\u2009]+ m<\/text>/);
    for (const [label, unit] of [['PISTES', 'km'], ['HIGHEST POINT', 'm']]) {
      const match = svg.match(new RegExp(`font-size="([\\d.]+)"[^>]*>${label}</text><text [^>]*font-size="([\\d.]+)"[^>]*>[^<]+<tspan [^>]*font-size="([\\d.]+)"[^>]*>${unit}</tspan>`));
      assert.ok(match && +match[2] > +match[1] && +match[2] > +match[3], label);
    }
  }
  assert.match(posterSvg({ ...args, kind: 'maps', only: 0 }), /1 DAY/);
});

test('the title leads the summary, with a single quieter line per resort on paper and phone', () => {
  const days = [recording(saas), recording(saas, 2), recording(verbier, 3)];
  const plan = planPoster([saas, verbier], days);
  for (const page of [pageFor('A2'), pageFor('phone')]) {
    const svg = previewSvg({ plan, days, page, title: 'Season', terrain: new Map(), pistes: new Map() });
    const title = +svg.match(/font-size="([\d.]+)"[^>]*>Season<\/text>/)[1];
    const figure = +svg.match(/>(?:RESORTS|SKI DAYS)<\/text><text [^>]*font-size="([\d.]+)"/)[1];
    const lines = [...svg.matchAll(/font-size="([\d.]+)"[^>]*>([12] days?) · [\d.\u2009]+ km · ↓ [\d\u2009]+ m<\/text>/g)];
    assert.deepEqual(lines.map(m => m[2]), ['2 days', '1 day']);
    assert.ok(figure < title * 0.7 && lines.every(m => +m[1] < figure));
    if (page.id === 'A2') {
      const [first, second] = layoutFor(plan, { page }).cells;
      assert.equal(first.map.y, second.map.y, 'the two square maps should still sit side by side');
    }
  }
});

test('nine resorts keep their figures separate from the maps on phone and both print orientations', () => {
  const picks = Array.from({ length: 9 }, (_, i) => ({
    ...saas, id: String(i), at: [7 + i, 46], box: [6.9 + i, 45.9, 7.1 + i, 46.1],
  }));
  const days = picks.map(({ id }) => ({
    id, date: '2026-02-01', resorts: [id], totals: { distance: 359500, descent: 74439 },
  }));
  const plan = planPoster(picks, days);
  const ridges = new Map(plan.panels.map(p => [ridgeKey(p), { png: 'data:image/png;base64,AA==' }]));
  for (const page of [pageFor('phone'), pageFor('phone', 'portrait', 'atlas'), pageFor('A2'), pageFor('A2', 'landscape')]) {
    const layout = layoutFor(plan, { page });
    const svg = previewSvg({ plan, days, page, ridges, title: 'My Ski Season', terrain: new Map(), pistes: new Map() });
    const values = [...svg.matchAll(/<text x="([\d.]+)" y="([\d.]+)" [^>]*>1(?: day|d) · 360 km · ↓ ?74\u2009400 m<\/text>/g)];
    assert.equal(values.length, 9);
    for (const [i, { caption: c, map }] of layout.cells.entries()) {
      const [, x, y] = values[i];
      assert.ok(+x >= c.x && +x < c.x + c.w && +y > c.y && +y < c.y + c.h);
      assert.ok(c.y + c.h <= map.y + 0.01);
    }
  }
});

test('edited captions stay with the same resort after reordering and reframing its days', () => {
  const first = recording(saas), second = recording(verbier, 2);
  const picks = [saas, verbier], [before] = planPoster(picks, [first, second]).panels;
  const texts = new Map([[before.nameKey, 'My Saas'], ['day:' + before.key, 'Snow & sun']]);
  const days = [second, first, recording(saas, 3, 0.025)];
  const plan = planPoster(renamed(orderDayPicks(picks, days), texts), days, texts);
  assert.equal(plan.panels[1].key, before.key);
  assert.notDeepEqual(plan.panels[1].frame, before.frame);
  assert.equal(plan.panels[1].name, 'My Saas');
  for (const page of [pageFor('phone'), pageFor('phone', 'portrait', 'atlas'), pageFor('A2'), pageFor('A2', 'portrait', 'atlas')]) {
    const args = { plan, page, days, texts, title: 'Season', terrain: new Map(), pistes: new Map(), fonts: {} };
    const preview = previewSvg(args), file = posterSvg(args);
    assert.ok(preview.includes('data-text="day:' + before.key + '" data-value="Snow &amp; sun"'));
    assert.match(file, />Snow &amp; sun<\/text>/);
    assert.doesNotMatch(file, /data-(?:text|value)=/);
  }
});

test('each map fits its own runs and rides across all days, independent of their order', () => {
  const a = recording(saas), b = recording(saas, 2, 0.025), c = recording(verbier, 3);
  const picks = [saas, verbier];
  const [one, other] = planPoster(picks, [a, c]).panels;
  const both = planPoster(picks, [a, b, c]);
  assert.deepEqual(both, planPoster(picks, [c, b, a]));
  const [p, unchanged] = both.panels;
  assert.deepEqual(unchanged, other);
  assert.ok(p.frame.n > one.frame.n && p.h > one.h);
  for (const d of [a, b]) for (const line of [...d.drawn.runs, ...d.drawn.lifts]) {
    for (const { lon, lat } of line) assert.ok(lon >= p.frame.w && lon <= p.frame.e && lat >= p.frame.s && lat <= p.frame.n);
  }
});

test('no drawable track keeps the full resort, including CSVs and untracked neighbours on a shared map', () => {
  const csv = { id: 2, date: '2026-02-02', resorts: [saas.id], totals: { distance: 45000, descent: 2000 } };
  const outside = { ...recording(verbier), resorts: [saas.id] };
  const [panel] = planPoster([saas], [csv, outside]).panels;
  assert.deepEqual(panel.frame, planPoster([saas]).panels[0].frame);
  assert.equal(panel.hasDays, true, 'CSV totals still need space in the caption');
  const [shared] = planPoster([saas, zermatt], [csv, recording(zermatt)]).panels;
  const [w, s, e, n] = saas.box;
  assert.ok(shared.frame.w <= w && shared.frame.s <= s && shared.frame.e >= e && shared.frame.n >= n);
});

test('edge tracks stay inside the public box and the crop does not change pre-trim statistics', () => {
  const [w, s] = saas.box;
  const point = (x, y) => ({ lon: w + x, lat: s + y, alt: 2000 });
  const day = { resorts: [saas.id], drawn: { runs: [[point(0.001, 0.001), point(0.005, 0.005)]], lifts: [] },
    full: { runs: [[point(0.001, 0.001), point(0.08, 0.08)]] } };
  const [p] = planPoster([saas], [day]).panels;
  assert.equal(p.frame.w, w);
  assert.equal(p.frame.s, s);
  assert.ok(p.frame.e < w + 0.08 && p.frame.n < s + 0.08);
  assert.ok(panelNumbers([day], p, () => 1).km > 9);
});

test('picks whose boxes overlap form one panel; others follow in pick order', () => {
  const g = groupPicks([zermatt, verbier, saas]);
  assert.equal(g.length, 2);
  assert.deepEqual(g[0].entries.map(e => e.id), [zermatt.id, saas.id]);
  assert.deepEqual(g[1].entries.map(e => e.id), [verbier.id]);
  assert.deepEqual(g[0].box, {
    w: Math.min(zermatt.box[0], saas.box[0]), s: Math.min(zermatt.box[1], saas.box[1]),
    e: Math.max(zermatt.box[2], saas.box[2]), n: Math.max(zermatt.box[3], saas.box[3]),
  });
});

test('group order follows the first pick of each group', () => {
  const g = groupPicks([verbier, zermatt, saas]);
  assert.deepEqual(g.map(x => x.entries[0].id), [verbier.id, zermatt.id]);
});

test('statistics skip a resort lying inside a larger picked one', () => {
  const s = posterStats([trois, courchevel]);
  assert.equal(s.resorts, 1);
  assert.equal(s.pisteKm, Math.round(Object.values(trois.km).reduce((a, b) => a + b, 0)));
  assert.equal(s.top, trois.top);
});

test('statistics count partly overlapping areas, and identical boxes both', () => {
  const s = posterStats([zermatt, valtournenche]);
  assert.equal(s.resorts, 2);
  const km = e => Object.values(e.km).reduce((a, b) => a + b, 0);
  assert.equal(s.pisteKm, Math.round(km(zermatt) + km(valtournenche)));
  assert.equal(s.top, Math.max(zermatt.top, valtournenche.top));
  const twin = { ...zermatt, id: 'twin' };
  assert.equal(posterStats([zermatt, twin]).resorts, 2);
});

test('the overview helpers are gone: the ridge band replaced the overview map', () => {
  for (const name of ['overviewMode', 'overviewScale', 'outlineSvg']) assert.equal(poster[name], undefined, name);
});

test('panelScale', () => {
  const square = (lat, km) => ({ w: 7, e: 7 + km * 1000 / (111320 * Math.cos(lat * Math.PI / 180)), s: lat - km * 1000 / 110574, n: lat });
  assert.deepEqual(panelScale({ w: 7, e: 7.1, s: 46, n: 46.1 }), { mPerUnit: 28, zoom: 12, step: 50 });
  const big = square(46, 40);
  const p = panelScale(big);
  assert.ok(Math.abs(p.mPerUnit - 57) < 1, String(p.mPerUnit));
  assert.equal(p.zoom, 11);
  assert.equal(p.step, 100);
  const tiles = tilesFor(big, p.zoom).length;
  assert.ok(tiles <= 64);
});
