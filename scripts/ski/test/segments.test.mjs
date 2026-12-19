import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitRunsLifts, countRuns } from '../segments.mjs';

const line = (n, f) => Array.from({ length: n }, (_, k) => f(k));

test('climb at 2 m/s is lift, descent is run', () => {
  const up = line(30, k => ({ lon: 7.7, lat: 46 + k * 1e-4, alt: 2000 + 2 * k, t: k }));
  const down = line(30, k => ({ lon: 7.7, lat: 46.003 - k * 1e-4, alt: 2058 - 3 * k, t: 30 + k }));
  const { runs, lifts } = splitRunsLifts([...up, ...down]);
  assert.equal(lifts.length, 1);
  assert.equal(runs.length, 1);
});

test('a 500 m jump breaks the path', () => {
  const a = line(10, k => ({ lon: 7.7, lat: 46 + k * 1e-5, alt: 2000 - k, t: k }));
  const b = line(10, k => ({ lon: 7.707, lat: 46 + k * 1e-5, alt: 1990 - k, t: 10 + k }));
  assert.equal(splitRunsLifts([...a, ...b]).runs.length, 2);
});

test('a 120 s pause breaks the path', () => {
  const a = line(10, k => ({ lon: 7.7, lat: 46 + k * 1e-5, alt: 2000 - k, t: k }));
  const b = line(10, k => ({ lon: 7.7, lat: 46.0001 + k * 1e-5, alt: 1990 - k, t: 130 + k }));
  assert.equal(splitRunsLifts([...a, ...b]).runs.length, 2);
});

test('counts runs with at least 30 m drop', () => {
  const seg = (a, b) => [{ alt: a }, { alt: b }];
  assert.equal(countRuns([seg(2500, 2100), seg(2100, 2085), seg(2000, 2030)]), 1);
});
