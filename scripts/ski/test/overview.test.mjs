import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boundsOf, overviewFrame, placeNumerals, numeralBox } from '../../../src/lib/atlas/overview.mjs';

test('one resort can accumulate several seasons of samples', () => {
  const points = Array(200_000).fill({ lon: 7.92, lat: 46.11 });
  points.push({ lon: 7.93, lat: 46.09 });
  assert.deepEqual(boundsOf(points), { w: 7.92, e: 7.93, s: 46.09, n: 46.11 });
});

test('the overview frame wraps every point with a margin', () => {
  const f = overviewFrame([{ lon: 7, lat: 46 }, { lon: 11, lat: 47 }], { lon: 0.5, lat: 0.3 });
  assert.deepEqual(f, { w: 6.5, e: 11.5, s: 45.7, n: 47.3 });
});

const frame = { w: 900, h: 560 };

test('numerals of nearby regions do not overlap and stay close to their region', () => {
  const regions = ['I', 'IV', 'V', 'IX', 'VI'].map((numeral, k) => ({ id: `r${k}`, numeral, x: 300 + k * 4, y: 250 + (k % 2) * 4 }));
  const placed = placeNumerals(regions, frame, 0.37);
  const boxes = placed.map(p => numeralBox(p, 0.37));
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], b = boxes[j];
    assert.ok(!(a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1), `${placed[i].numeral} / ${placed[j].numeral}`);
  }
  for (const [k, p] of placed.entries()) {
    assert.ok(Math.hypot(p.x - regions[k].x, p.y - regions[k].y) * 0.37 <= 40, `${p.numeral} drifted`);
  }
});

test('a numeral avoids boxes it is told to keep clear of', () => {
  const avoid = [{ x0: 290, x1: 310, y0: 240, y1: 260 }];
  const [p] = placeNumerals([{ id: 'a', numeral: 'II', x: 300, y: 250 }], frame, 0.37, avoid);
  const b = numeralBox(p, 0.37);
  assert.ok(!(b.x0 < 310 && 290 < b.x1 && b.y0 < 260 && 240 < b.y1));
});

test('numeral box grows with the font size', () => {
  const p = { numeral: 'IV', x: 100, y: 100 };
  assert.ok(numeralBox(p, 1, 19).x1 - numeralBox(p, 1, 19).x0 > numeralBox(p, 1).x1 - numeralBox(p, 1).x0);
});
