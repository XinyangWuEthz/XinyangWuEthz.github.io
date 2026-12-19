import { test } from 'node:test';
import assert from 'node:assert/strict';
import { framePanels, mergeOverlapping } from '../../../src/lib/atlas/panels.mjs';

const box = (resort, lon, lat, km) => {
  const dLon = km * 500 / (111320 * Math.cos(lat * Math.PI / 180)), dLat = km * 500 / 110574;
  return { resort, w: lon - dLon, e: lon + dLon, s: lat - dLat, n: lat + dLat };
};
const widthM = p => (p.e - p.w) * 111320 * Math.cos(((p.n + p.s) / 2) * Math.PI / 180);

test('a 1 km area grows to 8 km', () => {
  const [p] = framePanels([box('A', 9.7, 46.9, 1)]);
  assert.ok(Math.abs(widthM(p) - 8000) < 50, widthM(p));
});

test('areas 3 km apart merge', () => {
  assert.equal(framePanels([box('A', 11.40, 47.21, 2), box('B', 11.44, 47.21, 2)]).length, 1);
});

test('areas 40 km apart stay separate, west first', () => {
  const ps = framePanels([box('E', 8.2, 46.4, 3), box('W', 7.6, 46.4, 3)]);
  assert.deepEqual(ps.map(p => p.resorts), [['W'], ['E']]);
});

test('mergeOverlapping joins overlapping boxes and leaves the rest in place', () => {
  const out = mergeOverlapping([
    { resorts: ['a'], w: 0, e: 2, s: 0, n: 2 },
    { resorts: ['b'], w: 10, e: 12, s: 0, n: 2 },
    { resorts: ['c'], w: 1, e: 3, s: 1, n: 3 },
  ]);
  assert.equal(out.length, 2);
  assert.deepEqual(out[0], { resorts: ['a', 'c'], w: 0, e: 3, s: 0, n: 3 });
  assert.deepEqual(out[1].resorts, ['b']);
});
