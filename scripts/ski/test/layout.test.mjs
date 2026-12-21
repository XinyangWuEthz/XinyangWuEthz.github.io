import { test } from 'node:test';
import assert from 'node:assert/strict';
import { layoutPoster, layoutMaps, layoutBand, MARGIN, CAPTION_H, CELL_GAP, ATTRIBUTION_H, ATTRIBUTION_MIN_W, MIN_MAP_SIDE, BAND_MAX_SHARE, BAND_OVERLAP, MIN_BAND_SCALE, PAGE } from '../../../src/lib/atlas/layout.mjs';
import { PAPER_SIZES, pageFor } from '../../../src/lib/atlas/paper.mjs';

const ASPECTS = [0.6, 1, 1.6];
const panelsOf = n => Array.from({ length: n }, (_, i) => { const a = ASPECTS[i % 3]; return { w: 100 * a, h: 100 }; });
// Every poster has one print per panel; `undefined` is the band-less case (a caller that passes none).
const BANDS = n => [undefined, { count: n }];
const bandName = b => (b ? `band ${b.count}` : 'no band');
const EPS = 1e-6;
const inter = (a, b) => a.x < b.x + b.w - EPS && b.x < a.x + a.w - EPS && a.y < b.y + b.h - EPS && b.y < a.y + a.h - EPS;
const inside = (b, page) => b.x >= MARGIN - EPS && b.y >= MARGIN - EPS && b.x + b.w <= page.w - MARGIN + EPS && b.y + b.h <= page.h - MARGIN + EPS;

function boxesOf(l) {
  const named = [];
  for (const k of ['title', 'stats', 'band', 'legend', 'attribution']) if (l[k]) named.push([k, l[k]]);
  l.cells.forEach((c, i) => { named.push([`cell${i}`, c]); named.push([`map${i}`, c.map]); if (c.attribution) named.push([`attr${i}`, c.attribution]); });
  return named;
}

function assertDisjoint(l) {
  const flat = [['title', l.title], ['stats', l.stats], ['band', l.band], ['legend', l.legend], ['attribution', l.attribution], ...l.cells.map((c, i) => [`cell${i}`, c])].filter(([, b]) => b);
  for (let i = 0; i < flat.length; i++) for (let j = i + 1; j < flat.length; j++) assert.ok(!inter(flat[i][1], flat[j][1]), `${flat[i][0]} overlaps ${flat[j][0]}`);
  l.cells.forEach((c, i) => {
    assert.ok(c.map.x >= c.x - EPS && c.map.x + c.map.w <= c.x + c.w + EPS && c.map.y + c.map.h <= c.y + c.h + EPS, `map${i} outside its cell`);
    if (c.attribution) { assert.ok(!inter(c.map, c.attribution), `attr${i} overlaps its map`); assert.ok(c.attribution.y + c.attribution.h <= c.y + c.h + EPS, `attr${i} outside its cell`); }
  });
}
const allLayouts = [];

for (const n of [1, 2, 3, 5, 9]) for (const band of BANDS(n)) {
  test(`poster with ${n} panels, ${bandName(band)}`, () => {
    const panels = panelsOf(n);
    const l = layoutPoster({ panels, band });
    assert.deepEqual(l.page, { w: 1000, h: 1414.2 });
    assert.equal(l.cells.length, n);
    assert.equal(Boolean(l.band), Boolean(band));
    for (const [name, b] of boxesOf(l)) assert.ok(inside(b, l.page), `${name} leaves the margins: ${JSON.stringify(b)}`);
    assertDisjoint(l); allLayouts.push([`poster ${n} ${bandName(band)}`, l]);
    l.cells.forEach((c, i) => {
      const m = c.map, p = panels[i];
      assert.ok(m.x >= c.x - EPS && m.y >= c.y + CAPTION_H - EPS && m.x + m.w <= c.x + c.w + EPS && m.y + m.h <= c.y + c.h + EPS, `map${i} outside its cell`);
      assert.ok(Math.abs(m.w / m.h / (p.w / p.h) - 1) < 0.005, `map${i} aspect`);
      assert.ok(Math.max(m.w, m.h) >= 180, `map${i} longer side ${Math.max(m.w, m.h)}`);
    });
    // reading order: title/stats above the band above cells; legend and attribution at the bottom
    assert.ok(l.title.y + l.title.h <= l.stats.y + EPS);
    const top = l.band ?? l.cells[0];
    assert.ok(l.stats.y + l.stats.h <= top.y + EPS);
    if (l.band) {
      assert.ok(l.band.h <= BAND_MAX_SHARE * l.page.h + EPS);
      assert.equal(l.band.slots.length, n);
      for (const c of l.cells) assert.ok(l.band.y + l.band.h <= c.y + EPS);
    }
    for (const c of l.cells) assert.ok(c.y + c.h <= l.legend.y + EPS && l.legend.y + l.legend.h <= l.attribution.y + EPS);
  });
}

// Slots: 2:1, inside the band, within the content width, centred as a group, overlapping from two prints up.
function assertBand(b, count, page, label) {
  const contentW = page.w - 2 * MARGIN;
  assert.equal(b.slots.length, count, label);
  assert.ok(b.h <= BAND_MAX_SHARE * page.h + EPS, `${label}: band ${b.h} of ${page.h}`);
  assert.ok(Math.abs(b.x - MARGIN) < 0.02 && Math.abs(b.w - contentW) < 0.02, `${label}: band spans the content width`);
  for (const s of b.slots) {
    assert.ok(Math.abs(s.w / s.h - 2) < 0.01, `${label}: slot ${s.w} x ${s.h} is not 2:1`);
    assert.ok(s.x >= MARGIN - EPS && s.x + s.w <= page.w - MARGIN + EPS, `${label}: slot leaves the content width`);
    assert.ok(s.y >= b.y - EPS && s.y + s.h <= b.y + b.h + EPS, `${label}: slot leaves the band`);
  }
  const first = b.slots[0], last = b.slots[count - 1];
  assert.ok(Math.abs((first.x + last.x + last.w) / 2 - page.w / 2) < 0.02, `${label}: slots centred as a group`);
  for (let i = 1; i < count; i++) {
    const a = b.slots[i - 1], c = b.slots[i];
    assert.ok(c.x > a.x && c.x < a.x + a.w - EPS, `${label}: slot ${i} does not overlap its left neighbour`);
    assert.ok(Math.abs(c.y - a.y) < EPS && Math.abs(c.w - a.w) < EPS, `${label}: slots share a row and a size`);
  }
}

test('band slots for 1, 2, 5 and 9 prints: 2:1, overlapping, within the content width, at most 22 % of the page', () => {
  assert.equal(BAND_MAX_SHARE, 0.22);
  assert.equal(BAND_OVERLAP, 1.35);
  const contentW = PAGE.w - 2 * MARGIN;
  for (const n of [1, 2, 5, 9]) {
    const l = layoutPoster({ panels: panelsOf(n), band: { count: n } });
    assertBand(l.band, n, l.page, `poster ${n}`);
    // nominal width content / n × 1.35 (never wider than the content), only smaller when the 22 % cap bites
    const nominal = Math.min(contentW / n * BAND_OVERLAP, contentW);
    assert.ok(l.band.slots[0].w <= nominal + EPS, `${n}: ${l.band.slots[0].w} wider than ${nominal}`);
    const m = layoutMaps({ panels: panelsOf(n), band: { count: n } });
    assertBand(m.band, n, m.page, `maps ${n}`);
  }
  // 5 and 9 prints are small enough that neither the cap nor the shrink applies: exactly content / n × 1.35
  for (const n of [5, 9]) {
    const l = layoutPoster({ panels: Array.from({ length: n }, () => ({ w: 100, h: 100 })), band: { count: n } });
    assert.ok(Math.abs(l.band.slots[0].w - contentW / n * BAND_OVERLAP) < 0.02, `${n}: ${l.band.slots[0].w}`);
    assert.ok(Math.abs(l.band.slots[0].x - MARGIN) < 0.02 && Math.abs(l.band.slots[n - 1].x + l.band.slots[n - 1].w - (PAGE.w - MARGIN)) < 0.02,
      `${n}: the group spans the content width`);
  }
});

test('one print: slot width min(content × 1.35, content), capped by the band height, centred', () => {
  const contentW = PAGE.w - 2 * MARGIN;
  const b = layoutBand({ count: 1, page: PAGE, y: 200 });
  assert.equal(b.slots.length, 1);
  const s = b.slots[0];
  assert.ok(s.w <= contentW + EPS);
  assert.ok(Math.abs(s.x + s.w / 2 - PAGE.w / 2) < 0.02, 'centred');
  // content / 2 = 440 high would break the 22 % cap, so the slot is as large as the cap allows
  assert.ok(Math.abs(b.h - BAND_MAX_SHARE * PAGE.h) < 0.02, `band ${b.h}`);
  // on a page wide and short enough that the cap does not bite, the single slot is exactly the content width
  const tall = { w: 600, h: 3000 };
  const t = layoutBand({ count: 1, page: tall, y: 100 });
  assert.ok(Math.abs(t.slots[0].w - (tall.w - 2 * MARGIN)) < 0.02, `tall page slot ${t.slots[0].w}`);
});

test('the 22 % cap and the 30 % shrink hold on portrait and landscape pages', () => {
  const pages = [['portrait A-series', PAGE], ['landscape A-series', { w: PAGE.h, h: PAGE.w }], ['square', { w: 1000, h: 1000 }]];
  for (const [name, page] of pages) for (const n of [1, 2, 3, 5, 9]) {
    const full = layoutBand({ count: n, page, y: MARGIN });
    assertBand(full, n, page, `${name} ${n}`);
    const small = layoutBand({ count: n, page, y: MARGIN, scale: MIN_BAND_SCALE });
    assertBand(small, n, page, `${name} ${n} shrunk`);
    assert.ok(Math.abs(small.slots[0].w - MIN_BAND_SCALE * full.slots[0].w) < 0.02, `${name} ${n}: shrinks to 30 %`);
    assert.ok(small.h < full.h, `${name} ${n}: the band gets shorter`);
  }
  assert.equal(MIN_BAND_SCALE, 0.3);
});

test('nine panels keep every map at least MIN_MAP_SIDE under a band', () => {
  for (const aspect of [0.6, 1, 1.6, 3]) for (const make of [layoutPoster, layoutMaps]) {
    const l = make({ panels: Array.from({ length: 9 }, () => ({ w: 100 * aspect, h: 100 })), band: { count: 9 } });
    assert.equal(l.band.slots.length, 9);
    for (const c of l.cells) assert.ok(Math.max(c.map.w, c.map.h) >= MIN_MAP_SIDE - EPS, `${aspect}: ${c.map.w} x ${c.map.h}`);
  }
});

test('the poster without a band has the same boxes as before: no band key', () => {
  const l = layoutPoster({ panels: panelsOf(3) });
  assert.deepEqual(Object.keys(l), ['page', 'title', 'stats', 'cells', 'legend', 'attribution', 'cramped']);
  assert.deepEqual(layoutPoster({ panels: panelsOf(3), band: undefined }), l);
  const m = layoutMaps({ panels: panelsOf(3) });
  assert.deepEqual(Object.keys(m), ['page', 'cells', 'attribution', 'cramped']);
});

test('one panel without a band fills the width', () => {
  for (const a of [1, 1.6]) {
    const l = layoutPoster({ panels: [{ w: 100 * a, h: 100 }] });
    assert.ok(l.cells[0].map.w >= 700, String(l.cells[0].map.w));
  }
});

test('the band shrinks before maps fall under the minimum', () => {
  // Up to nine maps fit three rows under a full band on the A2 page (each ≥ 197), so the shrink only shows past
  // the tool's nine picks: ten squares need four rows, and the band of three gives way to 40 %.
  const panels = Array.from({ length: 10 }, () => ({ w: 100, h: 100 }));
  const full = layoutBand({ count: 3, page: PAGE, y: 0 });
  const l = layoutPoster({ panels, band: { count: 3 } });
  assert.ok(l.band.h < full.h - 1, `band ${l.band.h} not shrunk from ${full.h}`);
  assert.ok(l.band.slots[0].w >= MIN_BAND_SCALE * full.slots[0].w - EPS, 'never below 30 %');
  for (const c of l.cells) assert.ok(Math.max(c.map.w, c.map.h) >= 180);
});

test('layoutMaps with only returns exactly that panel, large, with its attribution', () => {
  const panels = panelsOf(5);
  const l = layoutMaps({ panels, band: { count: 5 }, only: 2 });
  assert.equal(l.cells.length, 1);
  assert.equal(l.cells[0].index, 2);
  assert.ok(Math.abs(l.cells[0].map.w / l.cells[0].map.h - panels[2].w / panels[2].h) < 0.01);
  assert.ok(l.cells[0].map.w >= 700 || l.cells[0].map.h >= 700);
  assert.equal(l.title, undefined); assert.equal(l.stats, undefined); assert.equal(l.legend, undefined);
  assert.equal(l.band, undefined, 'only → no band');
  const { map, attribution } = l.cells[0];
  assert.ok(attribution.y >= map.y + map.h - EPS && attribution.h >= ATTRIBUTION_H - EPS);
  for (const [name, b] of boxesOf(l)) assert.ok(inside(b, l.page), name);
  assertDisjoint(l); allLayouts.push(['only', l]);
});

test('layoutMaps with only puts that map on the chosen sheet, centred and as large as fits', () => {
  for (const page of [pageFor('A3', 'landscape'), pageFor('A2'), pageFor('18x24in')]) for (const a of [1.67, 1, 0.6, 0.3]) {
    const l = layoutMaps({ panels: [{ w: 100, h: 100 }, { w: 100 * a, h: 100 }], band: { count: 2 }, only: 1, page });
    const label = `${page.id} ${page.orientation} ${a}`;
    assert.deepEqual(l.page, { w: page.w, h: page.h }, label);
    assert.equal(l.band, undefined);
    const { map, attribution } = l.cells[0];
    assert.ok(Math.abs(map.w / map.h - a) < 0.01, `${label}: aspect`);
    assert.ok(Math.abs(map.x + map.w / 2 - page.w / 2) < 0.01, `${label}: map centred`);
    const fillsW = Math.abs(map.w - (page.w - 2 * MARGIN)) < 0.01;
    const fillsH = Math.abs(map.h - (page.h - 2 * MARGIN - CAPTION_H - ATTRIBUTION_H)) < 0.01;
    assert.ok(fillsW || fillsH, `${label}: map ${map.w} x ${map.h} fills neither way`);
    assert.ok(attribution.w >= ATTRIBUTION_MIN_W - EPS && attribution.y >= map.y + map.h - EPS, `${label}: attribution`);
    for (const [name, b] of boxesOf(l)) assert.ok(inside(b, l.page), `${label}: ${name}`);
    assertDisjoint(l); allLayouts.push([`only ${label}`, l]);
  }
  assert.deepEqual(layoutMaps({ panels: panelsOf(3), only: 0, page: pageFor('A3', 'landscape') }).page, { w: 1414.2, h: 1000 });
});

test('the poster and all maps keep the A-series page', () => {
  for (const n of [1, 3, 9]) for (const band of BANDS(n)) {
    assert.deepEqual(layoutPoster({ panels: panelsOf(n), band }).page, PAGE);
    assert.deepEqual(layoutMaps({ panels: panelsOf(n), band }).page, PAGE);
  }
});

test('layoutMaps without only has one page-level attribution and no per-cell ones', () => {
  for (const n of [1, 2, 5, 9]) for (const band of BANDS(n)) {
    const l = layoutMaps({ panels: panelsOf(n), band });
    assert.equal(l.cells.length, n);
    assert.deepEqual(l.cells.map(c => c.index), [...Array(n).keys()]);
    assert.ok(l.attribution);
    for (const c of l.cells) assert.equal(c.attribution, undefined);
    for (const [name, b] of boxesOf(l)) assert.ok(inside(b, l.page), name);
    for (const c of l.cells) assert.ok(c.y + c.h <= l.attribution.y + EPS);
    if (band) assert.ok(l.band.y + l.band.h <= Math.min(...l.cells.map(c => c.y)) + EPS, 'band above the maps');
    assertDisjoint(l); allLayouts.push([`maps ${n} ${bandName(band)}`, l]);
    for (const c of l.cells) assert.ok(Math.max(c.map.w, c.map.h) >= 180 - EPS, `maps ${n} ${bandName(band)}`);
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

test('two square panels without a band are large', () => {
  const l = layoutPoster({ panels: [{ w: 1, h: 1 }, { w: 1, h: 1 }] });
  for (const c of l.cells) assert.ok(Math.max(c.map.w, c.map.h) >= 440, String(c.map.w));
});

const blockBounds = l => {
  const above = l.band ?? l.stats;
  return { top: above.y + above.h + 28, bottom: l.legend.y - 28 };
};

test('little page height is left blank around the maps when they could grow', () => {
  const fixtures = [...allLayouts.filter(([n]) => n.startsWith('poster')),
    ['2 squares, no band', layoutPoster({ panels: [{ w: 1, h: 1 }, { w: 1, h: 1 }] })],
    ['2 squares + band', layoutPoster({ panels: [{ w: 1, h: 1 }, { w: 1, h: 1 }], band: { count: 2 } })]];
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

test('the band takes at most 22 % of the page height and its slots sit centred', () => {
  for (const make of [layoutPoster, layoutMaps]) {
    const l = make({ panels: panelsOf(3), band: { count: 3 } });
    assert.ok(l.band.h <= 0.22 * PAGE.h + EPS, String(l.band.h));
    const first = l.band.slots[0], last = l.band.slots[2];
    assert.ok(Math.abs((first.x + last.x + last.w) / 2 - PAGE.w / 2) < 0.02, JSON.stringify(l.band));
  }
});

test('three 0.75 panels under a band of three are each at least 245 wide', () => {
  const l = layoutPoster({ panels: Array.from({ length: 3 }, () => ({ w: 75, h: 100 })), band: { count: 3 } });
  assertDisjoint(l);
  for (const c of l.cells) assert.ok(c.map.w >= 245, `map ${c.map.w.toFixed(1)} x ${c.map.h.toFixed(1)}`);
});

test('two 1.3 panels under a band of two are each at least 380 wide', () => {
  const l = layoutPoster({ panels: Array.from({ length: 2 }, () => ({ w: 130, h: 100 })), band: { count: 2 } });
  assertDisjoint(l);
  for (const c of l.cells) assert.ok(c.map.w >= 380, `map ${c.map.w.toFixed(1)} x ${c.map.h.toFixed(1)}`);
});

// Cells grouped by row (same y), in order.
const rowsOf = l => [...new Set(l.cells.map(c => c.y))].map(y => l.cells.filter(c => c.y === y));
const groupCentre = row => (row[0].x + row[row.length - 1].x + row[row.length - 1].w) / 2;

test('a part-filled last row is centred on the page as a group', () => {
  const three = { panels: Array.from({ length: 3 }, () => ({ w: 75, h: 100 })), band: { count: 3 } };
  // a tall band (one print at the 22 % cap) leaves room for two rows of three, as the old wide overview did
  const five = { panels: Array.from({ length: 5 }, () => ({ w: 100, h: 100 })), band: { count: 1 } };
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

// ---- any sheet -------------------------------------------------------------------------------------------
const PANEL_ASPECTS = [1, 0.6, 1.6];
const sheetPanels = n => Array.from({ length: n }, (_, i) => ({ w: 100 * PANEL_ASPECTS[i % 3], h: 100 }));
const inPage = (b, page) => b.x >= -EPS && b.y >= -EPS && b.x + b.w <= page.w + EPS && b.y + b.h <= page.h + EPS;

test('every paper size and orientation lays out 1 to 9 panels inside the page without overlaps', () => {
  for (const { id } of PAPER_SIZES) for (const orientation of ['portrait', 'landscape']) for (let n = 1; n <= 9; n++) {
    const page = pageFor(id, orientation), label = `${id} ${orientation} ${n}`;
    const l = layoutPoster({ panels: sheetPanels(n), band: { count: n }, page });
    assert.deepEqual(l.page, { w: page.w, h: page.h }, label);
    const boxes = [...boxesOf(l), ...l.band.slots.map((s, i) => [`slot${i}`, s])];
    for (const [name, b] of boxes) assert.ok(inPage(b, page), `${label}: ${name} leaves the page`);
    for (let i = 0; i < l.cells.length; i++) for (let j = i + 1; j < l.cells.length; j++)
      assert.ok(!inter(l.cells[i], l.cells[j]), `${label}: cells ${i} and ${j} overlap`);
    assert.ok(l.band.h <= BAND_MAX_SHARE * page.h + 0.01, `${label}: band too tall`);   // boxes round to 0.01
    const smallest = Math.min(...l.cells.map(c => Math.max(c.map.w, c.map.h)));
    assert.equal(l.cramped, smallest < MIN_MAP_SIDE, `${label}: cramped flag`);
    if (orientation === 'portrait') {
      assert.ok(smallest >= MIN_MAP_SIDE, `${label}: smallest map ${smallest}`);
      assert.equal(l.cramped, false, label);
    }
  }
});

const rowsIn = l => { const m = new Map(); for (const c of l.cells) m.set(c.y, (m.get(c.y) ?? 0) + 1); return [...m.values()]; };

test('the phone screen keeps 1, 4 and 9 square maps inside the page', () => {
  const page = pageFor('phone');
  for (const n of [1, 4, 9]) {
    const l = layoutPoster({ panels: Array.from({ length: n }, () => ({ w: 100, h: 100 })), band: { count: n }, page });
    assert.equal(l.cells.length, n);
    for (const c of l.cells) assert.ok(inPage(c, page) && inPage(c.map, page), `${n} maps: cell ${c.index}`);
  }
});

test('nine square panels on A2 landscape are cramped', () => {
  const l = layoutPoster({ panels: Array.from({ length: 9 }, () => ({ w: 100, h: 100 })), band: { count: 9 }, page: pageFor('A2', 'landscape') });
  assert.equal(l.cramped, true);
});

test('a landscape sheet can take four columns, a portrait one three', () => {
  const panels = Array.from({ length: 8 }, () => ({ w: 60, h: 100 }));
  assert.deepEqual(rowsIn(layoutPoster({ panels, band: { count: 8 }, page: pageFor('A2', 'landscape') })), [4, 4]);
  assert.ok(Math.max(...rowsIn(layoutPoster({ panels, band: { count: 8 } }))) <= 3);
});

test('one tall panel on A4 landscape keeps its print and its map apart, inside the page', () => {
  const page = pageFor('A4', 'landscape');
  const l = layoutPoster({ panels: [{ w: 60, h: 100 }], band: { count: 1 }, page });
  const slot = l.band.slots[0], map = l.cells[0].map;
  assert.ok(inPage(slot, page) && inPage(map, page));
  assert.ok(!inter(slot, map));
});

test('without a page the layout is the A2 portrait one', () => {
  for (const n of [1, 3, 9]) {
    const panels = sheetPanels(n), band = { count: n };
    assert.deepEqual(layoutPoster({ panels, band }), layoutPoster({ panels, band, page: pageFor('A2') }));
    assert.deepEqual(layoutMaps({ panels, band }), layoutMaps({ panels, band, page: pageFor('A2') }));
  }
});
