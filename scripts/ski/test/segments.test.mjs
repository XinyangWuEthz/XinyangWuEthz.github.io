import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitRunsLifts, countRuns, trimEnds } from '../../../src/lib/atlas/segments.mjs';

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

test('trimEnds drops the first and last 300 m of a day', () => {
  // 100 points, ~11 m apart northwards: 1.1 km in total
  const pts = line(100, k => ({ lon: 7.7, lat: 46 + k * 1e-4, alt: 2000, t: k }));
  const kept = trimEnds(pts, 300);
  assert.ok(kept[0].lat - 46 >= 300 / 110574 - 1e-4, 'start trimmed');
  assert.ok(pts[99].lat - kept[kept.length - 1].lat >= 300 / 110574 - 1e-4, 'end trimmed');
  assert.ok(kept.length > 30 && kept.length < 50);
});

test('run and lift segments do not share a point', () => {
  const up = line(30, k => ({ lon: 7.7, lat: 46 + k * 1e-4, alt: 2000 + 2 * k, t: k }));
  const down = line(30, k => ({ lon: 7.7, lat: 46.003 - k * 1e-4, alt: 2058 - 3 * k, t: 30 + k }));
  const { runs, lifts } = splitRunsLifts([...up, ...down]);
  const ends = new Set([...runs, ...lifts].flatMap(s => [s[0], s[s.length - 1]]));
  for (const s of [...runs, ...lifts]) for (const p of s.slice(1, -1)) assert.ok(!ends.has(p));
  const firsts = [...runs, ...lifts].map(s => s[0]), lasts = [...runs, ...lifts].map(s => s[s.length - 1]);
  assert.ok(firsts.every(f => !lasts.includes(f)));
});
