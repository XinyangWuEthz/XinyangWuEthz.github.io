import { test } from 'node:test';
import assert from 'node:assert/strict';
import { layoutPoster, layoutMaps, MARGIN, CAPTION_H, CELL_GAP, ATTRIBUTION_H } from '../../../src/lib/atlas/layout.mjs';

const ASPECTS = [0.6, 1, 1.6];
const panelsOf = n => Array.from({ length: n }, (_, i) => { const a = ASPECTS[i % 3]; return { w: 100 * a, h: 100 }; });
const OVERVIEWS = [{ mode: 'none' }, { mode: 'inset', w: 400, h: 300 }, { mode: 'wide', w: 1200, h: 400 }, { mode: 'tall', w: 300, h: 500 }];
const EPS = 1e-6;
const inter = (a, b) => a.x < b.x + b.w - EPS && b.x < a.x + a.w - EPS && a.y < b.y + b.h - EPS && b.y < a.y + a.h - EPS;
const inside = (b, page) => b.x >= MARGIN - EPS && b.y >= MARGIN - EPS && b.x + b.w <= page.w - MARGIN + EPS && b.y + b.h <= page.h - MARGIN + EPS;

function boxesOf(l) {
  const named = [];
  for (const k of ['title', 'stats', 'overview', 'legend', 'attribution']) if (l[k]) named.push([k, l[k]]);
  l.cells.forEach((c, i) => { named.push([`cell${i}`, c]); named.push([`map${i}`, c.map]); if (c.attribution) named.push([`attr${i}`, c.attribution]); });
  return named;
}

for (const n of [1, 2, 3, 5, 9]) for (const overview of OVERVIEWS) {
  test(`poster with ${n} panels, overview ${overview.mode}`, () => {
    const panels = panelsOf(n);
    const l = layoutPoster({ panels, overview });
    assert.deepEqual(l.page, { w: 1000, h: 1414.2 });
    assert.equal(l.cells.length, n);
    assert.equal(Boolean(l.overview), overview.mode !== 'none');
    for (const [name, b] of boxesOf(l)) assert.ok(inside(b, l.page), `${name} leaves the margins: ${JSON.stringify(b)}`);
    // top-level boxes and cells are pairwise disjoint (a map lies inside its own cell)
    const flat = [['title', l.title], ['stats', l.stats], ['overview', l.overview], ['legend', l.legend], ['attribution', l.attribution], ...l.cells.map((c, i) => [`cell${i}`, c])].filter(([, b]) => b);
    for (let i = 0; i < flat.length; i++) for (let j = i + 1; j < flat.length; j++) assert.ok(!inter(flat[i][1], flat[j][1]), `${flat[i][0]} overlaps ${flat[j][0]}`);
    l.cells.forEach((c, i) => {
      const m = c.map, p = panels[i];
      assert.ok(m.x >= c.x - EPS && m.y >= c.y + CAPTION_H - EPS && m.x + m.w <= c.x + c.w + EPS && m.y + m.h <= c.y + c.h + EPS, `map${i} outside its cell`);
      assert.ok(Math.abs(m.w / m.h / (p.w / p.h) - 1) < 0.005, `map${i} aspect`);
      assert.ok(Math.max(m.w, m.h) >= 180, `map${i} longer side ${Math.max(m.w, m.h)}`);
    });
    // reading order: title/stats above overview above cells; legend and attribution at the bottom
    assert.ok(l.title.y + l.title.h <= l.stats.y + EPS);
    const top = l.overview ?? l.cells[0];
    assert.ok(l.stats.y + l.stats.h <= top.y + EPS);
    if (l.overview) {
      assert.ok(l.overview.h <= 0.32 * l.page.h + EPS);
      assert.ok(Math.abs(l.overview.w / l.overview.h / (overview.w / overview.h) - 1) < 0.005);
      for (const c of l.cells) assert.ok(l.overview.y + l.overview.h <= c.y + EPS);
    }
    for (const c of l.cells) assert.ok(c.y + c.h <= l.legend.y + EPS && l.legend.y + l.legend.h <= l.attribution.y + EPS);
  });
}

test('one panel without overview fills the width', () => {
  for (const a of [1, 1.6]) {
    const l = layoutPoster({ panels: [{ w: 100 * a, h: 100 }], overview: { mode: 'none' } });
    assert.ok(l.cells[0].map.w >= 700, String(l.cells[0].map.w));
  }
});

test('the overview shrinks before maps fall under the minimum', () => {
  const l = layoutPoster({ panels: panelsOf(9).map(() => ({ w: 60, h: 100 })), overview: { mode: 'x', w: 800, h: 800 } });
  assert.ok(l.overview.h < 0.32 * l.page.h);
  for (const c of l.cells) assert.ok(Math.max(c.map.w, c.map.h) >= 180);
});

test('layoutMaps with only returns exactly that panel, large, with its attribution', () => {
  const panels = panelsOf(5);
  const l = layoutMaps({ panels, overview: { mode: 'inset', w: 400, h: 300 }, only: 2 });
  assert.equal(l.cells.length, 1);
  assert.equal(l.cells[0].index, 2);
  assert.ok(Math.abs(l.cells[0].map.w / l.cells[0].map.h - panels[2].w / panels[2].h) < 0.01);
  assert.ok(l.cells[0].map.w >= 700 || l.cells[0].map.h >= 700);
  assert.equal(l.title, undefined); assert.equal(l.stats, undefined); assert.equal(l.legend, undefined);
  assert.equal(l.overview, undefined);
  const { map, attribution } = l.cells[0];
  assert.ok(attribution.y >= map.y + map.h - EPS && attribution.h >= ATTRIBUTION_H - EPS);
  for (const [name, b] of boxesOf(l)) assert.ok(inside(b, l.page), name);
});

test('layoutMaps without only lays out every map with an attribution under each', () => {
  const l = layoutMaps({ panels: panelsOf(5), overview: { mode: 'none' } });
  assert.equal(l.cells.length, 5);
  assert.deepEqual(l.cells.map(c => c.index), [0, 1, 2, 3, 4]);
  for (const c of l.cells) assert.ok(c.attribution.y >= c.map.y + c.map.h - EPS && c.attribution.y + c.attribution.h <= c.y + c.h + EPS);
  for (const [name, b] of boxesOf(l)) assert.ok(inside(b, l.page), name);
  assert.ok(CELL_GAP > 0);
});
