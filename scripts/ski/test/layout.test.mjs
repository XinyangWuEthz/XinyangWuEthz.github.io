import { test } from 'node:test';
import assert from 'node:assert/strict';
import { layoutPoster, layoutMaps, MARGIN, CAPTION_H, CELL_GAP, ATTRIBUTION_H, ATTRIBUTION_MIN_W, OVERVIEW_MAX_SHARE, PAGE } from '../../../src/lib/atlas/layout.mjs';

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

function assertDisjoint(l) {
  const flat = [['title', l.title], ['stats', l.stats], ['overview', l.overview], ['legend', l.legend], ['attribution', l.attribution], ...l.cells.map((c, i) => [`cell${i}`, c])].filter(([, b]) => b);
  for (let i = 0; i < flat.length; i++) for (let j = i + 1; j < flat.length; j++) assert.ok(!inter(flat[i][1], flat[j][1]), `${flat[i][0]} overlaps ${flat[j][0]}`);
  l.cells.forEach((c, i) => {
    assert.ok(c.map.x >= c.x - EPS && c.map.x + c.map.w <= c.x + c.w + EPS && c.map.y + c.map.h <= c.y + c.h + EPS, `map${i} outside its cell`);
    if (c.attribution) { assert.ok(!inter(c.map, c.attribution), `attr${i} overlaps its map`); assert.ok(c.attribution.y + c.attribution.h <= c.y + c.h + EPS, `attr${i} outside its cell`); }
  });
}
const allLayouts = [];

for (const n of [1, 2, 3, 5, 9]) for (const overview of OVERVIEWS) {
  test(`poster with ${n} panels, overview ${overview.mode}`, () => {
    const panels = panelsOf(n);
    const l = layoutPoster({ panels, overview });
    assert.deepEqual(l.page, { w: 1000, h: 1414.2 });
    assert.equal(l.cells.length, n);
    assert.equal(Boolean(l.overview), overview.mode !== 'none');
    for (const [name, b] of boxesOf(l)) assert.ok(inside(b, l.page), `${name} leaves the margins: ${JSON.stringify(b)}`);
    assertDisjoint(l); allLayouts.push([`poster ${n} ${overview.mode}`, l]);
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
      assert.ok(l.overview.h <= OVERVIEW_MAX_SHARE * l.page.h + EPS);
      assert.ok(Math.abs(l.overview.x + l.overview.w / 2 - l.page.w / 2) < 0.02, 'overview centred');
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
  assert.ok(l.overview.h < OVERVIEW_MAX_SHARE * l.page.h);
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
  assertDisjoint(l); allLayouts.push(['only', l]);
});

test('layoutMaps with only sizes the page to that map, its caption and its attribution', () => {
  for (const a of [1.67, 1, 0.6, 0.3]) {
    const l = layoutMaps({ panels: [{ w: 100, h: 100 }, { w: 100 * a, h: 100 }], overview: { mode: 'inset', w: 400, h: 300 }, only: 1 });
    const { map, attribution } = l.cells[0];
    assert.ok(Math.abs(map.w / map.h - a) < 0.01, `aspect ${a}`);
    assert.ok(Math.max(map.w, map.h) >= 700, `map ${map.w} x ${map.h}`);
    assert.ok(Math.abs(l.page.h - (2 * MARGIN + CAPTION_H + map.h + ATTRIBUTION_H)) < 0.02, `page height ${l.page.h} for ${a}`);
    assert.ok(Math.abs(l.page.w - (2 * MARGIN + Math.max(map.w, ATTRIBUTION_MIN_W))) < 0.02, `page width ${l.page.w} for ${a}`);
    assert.ok(l.page.w <= PAGE.w + EPS && l.page.h <= PAGE.h + EPS, 'never larger than the poster page');
    assert.ok(Math.abs(map.x + map.w / 2 - l.page.w / 2) < 0.02, 'map centred');
    assert.ok(attribution.w >= ATTRIBUTION_MIN_W - EPS && Math.abs(attribution.y + attribution.h + MARGIN - l.page.h) < 0.02);
    for (const [name, b] of boxesOf(l)) assert.ok(inside(b, l.page), `${a}: ${name}`);
    assertDisjoint(l); allLayouts.push([`only ${a}`, l]);
  }
  // a 1.67 : 1 map is a landscape page the map mostly fills, not a portrait page that is 60 % blank
  const wide = layoutMaps({ panels: [{ w: 167, h: 100 }], overview: { mode: 'none' }, only: 0 });
  assert.ok(wide.page.w > wide.page.h);
  assert.ok(wide.cells[0].map.w * wide.cells[0].map.h >= 0.6 * wide.page.w * wide.page.h);
});

test('the poster and all maps keep the A-series page', () => {
  for (const n of [1, 3, 9]) for (const overview of OVERVIEWS) {
    assert.deepEqual(layoutPoster({ panels: panelsOf(n), overview }).page, PAGE);
    assert.deepEqual(layoutMaps({ panels: panelsOf(n), overview }).page, PAGE);
  }
});

test('layoutMaps without only has one page-level attribution and no per-cell ones', () => {
  for (const n of [1, 2, 5, 9]) for (const overview of OVERVIEWS) {
    const l = layoutMaps({ panels: panelsOf(n), overview });
    assert.equal(l.cells.length, n);
    assert.deepEqual(l.cells.map(c => c.index), [...Array(n).keys()]);
    assert.ok(l.attribution);
    for (const c of l.cells) assert.equal(c.attribution, undefined);
    for (const [name, b] of boxesOf(l)) assert.ok(inside(b, l.page), name);
    for (const c of l.cells) assert.ok(c.y + c.h <= l.attribution.y + EPS);
    assertDisjoint(l); allLayouts.push([`maps ${n} ${overview.mode}`, l]);
    for (const c of l.cells) assert.ok(Math.max(c.map.w, c.map.h) >= 180 - EPS, `maps ${n} ${overview.mode}`);
  }
  assert.ok(CELL_GAP > 0);
});

test('every attribution box is wide enough for the credit line', () => {
  assert.ok(ATTRIBUTION_MIN_W >= 520);
  let seen = 0;
  for (const [name, l] of allLayouts) for (const a of [l.attribution, ...l.cells.map(c => c.attribution)].filter(Boolean)) {
    seen++; assert.ok(a.w >= 520, `${name}: attribution ${a.w} wide`);
  }
  assert.ok(seen > 20);
});

test('two square panels without overview are large', () => {
  const l = layoutPoster({ panels: [{ w: 1, h: 1 }, { w: 1, h: 1 }], overview: { mode: 'none' } });
  for (const c of l.cells) assert.ok(Math.max(c.map.w, c.map.h) >= 440, String(c.map.w));
});

const blockBounds = l => {
  const above = l.overview ?? l.stats;
  return { top: above.y + above.h + 28, bottom: l.legend.y - 28 };
};

test('little page height is left blank around the maps when they could grow', () => {
  const fixtures = [...allLayouts.filter(([n]) => n.startsWith('poster')),
    ['2 squares, no overview', layoutPoster({ panels: [{ w: 1, h: 1 }, { w: 1, h: 1 }], overview: { mode: 'none' } })],
    ['2 squares + terrain overview', layoutPoster({ panels: [{ w: 1, h: 1 }, { w: 1, h: 1 }], overview: { mode: 'terrain', w: 1200, h: 500 } })]];
  for (const [name, l] of fixtures) {
    const { top, bottom } = blockBounds(l), avail = bottom - top;
    const used = Math.max(...l.cells.map(c => c.map.y + c.map.h)) - (Math.min(...l.cells.map(c => c.map.y)) - CAPTION_H);
    assert.ok(avail - used <= 0.35 * avail, `${name}: ${avail - used} blank of ${avail}`);
  }
});

test('the row block is centred vertically and every map horizontally in its cell', () => {
  for (const [name, l] of allLayouts.filter(([n]) => n.startsWith('poster'))) {
    const { top, bottom } = blockBounds(l);
    const first = Math.min(...l.cells.map(c => c.map.y)) - CAPTION_H, last = Math.max(...l.cells.map(c => c.map.y + c.map.h));
    assert.ok(Math.abs((first - top) - (bottom - last)) <= 1, `${name}: ${first - top} above, ${bottom - last} below`);
    l.cells.forEach((c, i) => assert.ok(Math.abs(c.map.x + c.map.w / 2 - (c.x + c.w / 2)) <= 1, `${name}: map${i} off-centre`));
  }
});

test('the overview takes at most 22 % of the page height and sits centred', () => {
  assert.equal(OVERVIEW_MAX_SHARE, 0.22);
  for (const make of [layoutPoster, layoutMaps]) {
    const l = make({ panels: panelsOf(3), overview: { mode: 'terrain', w: 800, h: 800 } });
    assert.ok(l.overview.h <= 0.22 * PAGE.h + EPS, String(l.overview.h));
    assert.ok(Math.abs(l.overview.x - (PAGE.w - l.overview.w) / 2) < 0.02, JSON.stringify(l.overview));
  }
});

// Target was 270: one row of three (277 wide) leaves 46 % of the block blank, over the 35 % limit, and the
// overview may not shrink while maps stay above the minimum, so two rows of two columns (245.7) is the best.
test('three 0.75 panels under a square overview are each at least 245 wide', () => {
  const l = layoutPoster({ panels: Array.from({ length: 3 }, () => ({ w: 75, h: 100 })), overview: { mode: 'terrain', w: 800, h: 800 } });
  assertDisjoint(l);
  for (const c of l.cells) assert.ok(c.map.w >= 245, `map ${c.map.w.toFixed(1)} x ${c.map.h.toFixed(1)}`);
});

test('two 1.3 panels under a square overview are each at least 380 wide', () => {
  const l = layoutPoster({ panels: Array.from({ length: 2 }, () => ({ w: 130, h: 100 })), overview: { mode: 'terrain', w: 800, h: 800 } });
  assertDisjoint(l);
  for (const c of l.cells) assert.ok(c.map.w >= 380, `map ${c.map.w.toFixed(1)} x ${c.map.h.toFixed(1)}`);
});

// Cells grouped by row (same y), in order.
const rowsOf = l => [...new Set(l.cells.map(c => c.y))].map(y => l.cells.filter(c => c.y === y));
const groupCentre = row => (row[0].x + row[row.length - 1].x + row[row.length - 1].w) / 2;

test('a part-filled last row is centred on the page as a group', () => {
  const three = { panels: Array.from({ length: 3 }, () => ({ w: 75, h: 100 })), overview: { mode: 'terrain', w: 800, h: 800 } };
  const five = { panels: Array.from({ length: 5 }, () => ({ w: 100, h: 100 })), overview: { mode: 'terrain', w: 1200, h: 400 } };
  for (const make of [layoutPoster, layoutMaps]) {
    const r3 = rowsOf(make(three));
    assert.deepEqual(r3.map(r => r.length), [2, 1], '3 panels in 2 columns');
    assert.ok(Math.abs(groupCentre(r3[1]) - PAGE.w / 2) <= 1, `last cell centre ${groupCentre(r3[1])}`);
    const r5 = rowsOf(make(five));
    assert.deepEqual(r5.map(r => r.length), [3, 2], '5 panels in 3 columns');
    assert.ok(Math.abs(groupCentre(r5[1]) - PAGE.w / 2) <= 1, `last row centre ${groupCentre(r5[1])}`);
    assert.ok(Math.abs(r5[1][1].x - (r5[1][0].x + r5[1][0].w) - CELL_GAP) < 0.02, 'cells keep the gap');
    assert.ok(Math.abs(r5[1][0].w - r5[0][0].w) < 0.02, 'cells keep the column width');
    for (const row of [r3[0], r5[0]]) assert.ok(Math.abs(row[0].x - MARGIN) < 0.02, 'a full row starts at the margin');
  }
});
