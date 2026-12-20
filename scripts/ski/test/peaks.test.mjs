import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickPeaks, labelSide, labelBox } from '../../../src/lib/atlas/labels.mjs';
import { cacheCovers } from '../peaks.mjs';

const frame = { w: 500, h: 400 };

test('keeps the highest peaks inside the inset frame', () => {
  const c = [
    { name: 'Edge', alt: 4000, x: 20, y: 200 },
    { name: 'A', alt: 3500, x: 250, y: 200 },
    { name: 'B', alt: 3000, x: 100, y: 100 },
  ];
  assert.deepEqual(pickPeaks(c, frame).map(p => p.name), ['A', 'B']);
});

test('skips a lower peak too close to a kept one', () => {
  const c = [
    { name: 'High', alt: 3500, x: 250, y: 200 },
    { name: 'Shoulder', alt: 3400, x: 280, y: 210 },
    { name: 'Far', alt: 3000, x: 400, y: 300 },
  ];
  assert.deepEqual(pickPeaks(c, frame).map(p => p.name), ['High', 'Far']);
});

test('at most four', () => {
  const c = Array.from({ length: 8 }, (_, k) => ({ name: `P${k}`, alt: 3000 - k, x: 70 + k * 50, y: 80 + (k % 2) * 200 }));
  assert.equal(pickPeaks(c, frame).length, 4);
});

test('drops a peak whose phone label would cover a resort label', () => {
  const c = [
    { name: 'Coverer', alt: 3500, x: 150, y: 202 },
    { name: 'Clear', alt: 3000, x: 150, y: 330 },
  ];
  const resorts = [{ name: 'Resort Village', x: 120, y: 200 }];
  assert.deepEqual(pickPeaks(c, frame, { avoid: resorts, pxPerUnit: 0.5 }).map(p => p.name), ['Clear']);
});

test('drops a peak whose label would cover a kept peak label', () => {
  const c = [
    { name: 'Long Peak Name', alt: 3500, x: 100, y: 200 },
    { name: 'Neighbour', alt: 3400, x: 250, y: 205 },
  ];
  assert.deepEqual(pickPeaks(c, frame, { pxPerUnit: 0.5 }).map(p => p.name), ['Long Peak Name']);
});

const small = { w: 286, h: 286 };

test('label goes right when it fits, left near the right edge, below when neither side fits', () => {
  assert.equal(labelSide({ name: 'Dom', x: 40, y: 143 }, small, 0.51), 'r');
  assert.equal(labelSide({ name: 'Dom', x: 270, y: 143 }, small, 0.51), 'l');
  assert.equal(labelSide({ name: 'Fideriser Heuberge', x: 143, y: 143 }, small, 0.51), 'b');
  assert.equal(labelSide({ name: 'Fideriser Heuberge', x: 60, y: 143 }, small, 0.51), null);
});

test('a peak whose label fits nowhere in the panel is dropped; kept peaks carry their side', () => {
  const c = [{ name: 'A Very Long Peak Name Indeed', alt: 3500, x: 70, y: 143 }, { name: 'Dom', alt: 3000, x: 200, y: 200 }];
  const kept = pickPeaks(c, small, { pxPerUnit: 0.51, inset: 20 });
  assert.deepEqual(kept.map(p => [p.name, p.side]), [['Dom', 'r']]);
});

test('a peak cache is reused only for frames inside the area it was fetched for', () => {
  const cache = { bbox: { w: 7.0, e: 7.2, s: 46.0, n: 46.2 }, peaks: [] };
  assert.equal(cacheCovers(cache, { w: 7.05, e: 7.15, s: 46.05, n: 46.15 }), true);
  assert.equal(cacheCovers(cache, { w: 6.95, e: 7.15, s: 46.05, n: 46.15 }), false);
  assert.equal(cacheCovers([{ name: 'legacy' }], { w: 7.05, e: 7.15, s: 46.05, n: 46.15 }), false);
});

test('near a side edge with no room beside it, the label hangs below and leans inward', () => {
  // 19 characters ≈ 128 px, panel 146 px wide at 0.51 px/unit
  assert.equal(labelSide({ name: 'Verbier · 4 Vallées', x: 45, y: 143 }, small, 0.51), 'br');
  assert.equal(labelSide({ name: 'Verbier · 4 Vallées', x: 241, y: 143 }, small, 0.51), 'bl');
});

test('placeLabels: a label may sit next to its own dot but not over another dot or label', async () => {
  const { placeLabels } = await import('../../../src/lib/atlas/labels.mjs');
  const frame = { w: 400, h: 400 };
  const placed = placeLabels([
    { name: 'Zermatt', x: 100, y: 200 },
    { name: 'Saas-Fee', x: 112, y: 200 },   // right where Zermatt's label would run
    { name: 'Far', x: 300, y: 100 },
  ], frame, 1);
  assert.equal(placed[0].side, 'l');        // its right side is blocked by Saas-Fee's dot
  assert.equal(placed[1].side, 'r');
  assert.equal(placed[2].side, 'r');
});

test('labelBox for side t lies wholly above the mark', () => {
  const m = { name: 'Dom', x: 100, y: 100 };
  const b = labelBox(m, 0.5, 't');
  assert.ok(b.y1 <= m.y && b.y0 < b.y1);
  assert.ok(Math.abs((b.x0 + b.x1) / 2 - m.x) < 1e-9);
});

test('labelBox tl ends at the mark, tr starts at it', () => {
  const m = { name: 'Dom', x: 100, y: 100 };
  const l = labelBox(m, 0.5, 'tl'), r = labelBox(m, 0.5, 'tr');
  assert.ok(l.x1 >= m.x && l.x1 <= m.x + 10 / 0.5 && l.x0 < m.x);
  assert.ok(r.x0 <= m.x && r.x0 >= m.x - 10 / 0.5 && r.x1 > m.x);
  assert.ok(l.y1 <= m.y && r.y1 <= m.y);
});
