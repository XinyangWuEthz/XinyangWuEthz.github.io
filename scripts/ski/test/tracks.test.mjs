// Your runs and lifts as map layers, and the numbers under a resort's name; synthetic tracks only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prepareDay, clipToFrame, runOpacity, trackLineSets, panelNumbers, numbersLine, amounts } from '../../../src/lib/atlas/tracks.mjs';
import { splitRunsLifts, leaveEnds, haversineM } from '../../../src/lib/atlas/segments.mjs';
import { skiPoints } from './ski-day.mjs';

const frame = { w: 7.6, e: 7.8, s: 45.9, n: 46.1 };
const panel = { frame };
const gpxDay = (o = {}) => prepareDay({ date: '2026-01-12', points: skiPoints(o), totals: null });
const lengthM = seg => seg.slice(1).reduce((t, p, k) => t + haversineM(seg[k], p), 0);
const close = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} vs ${b}`);

test('a prepared day keeps the whole track for numbers and a trimmed one for drawing', () => {
  const points = skiPoints(), day = prepareDay({ date: 'x', points, totals: null, id: 3 });
  assert.equal(day.id, 3);
  assert.deepEqual(day.full, splitRunsLifts(points));
  assert.deepEqual(day.trimmed, leaveEnds(points));
  assert.deepEqual(day.drawn, splitRunsLifts(leaveEnds(points)));
  assert.ok(day.drawn.runs.flat().length < day.full.runs.flat().length);
});

// Laps, then a walk of 900 m to a door at 1.5 m/s, then an hour indoors with the position wandering a few metres.
function eveningAtTheDoor() {
  const pts = skiPoints({ laps: 3 }), last = pts.at(-1), door = { lon: last.lon, lat: last.lat - 0.0081 };
  for (let k = 1; k <= 120; k++) pts.push({ lon: last.lon, lat: last.lat - 0.0081 * k / 120, alt: 2000, t: last.t + k * 5 });
  for (let k = 1; k <= 720; k++) pts.push({ lon: door.lon + Math.sin(k * 1.7) * 3e-5, lat: door.lat + Math.cos(k * 2.3) * 3e-5, alt: 2000, t: last.t + 600 + k * 5 });
  return { pts, door };
}

test('a watch left on indoors: nothing is drawn within 300 m of the door, in the evening or the morning', () => {
  const { pts, door } = eveningAtTheDoor();
  const morning = pts.map((p, k) => ({ ...pts[pts.length - 1 - k], t: p.t }));
  for (const points of [pts, morning]) {
    const { trimmed } = prepareDay({ date: 'x', points, totals: null });
    assert.ok(trimmed.length > 300, 'the laps stay');
    const nearest = Math.min(...trimmed.map(p => haversineM(p, door)));
    assert.ok(nearest > 290, `${Math.round(nearest)} m from the door`);
  }
});

test('a day that never gets 300 m from its ends leaves nothing to draw', () => {
  const small = skiPoints().map(p => ({ ...p, lat: 46 + (p.lat - 46) * 0.2 }));
  assert.deepEqual(leaveEnds(small), []);
  assert.deepEqual(leaveEnds([]), []);
});

test('clipping keeps only points in the frame; a line that leaves and returns becomes two', () => {
  const at = lon => ({ lon, lat: 46 });
  const line = [7.7, 7.75, 7.9, 7.95, 7.72, 7.71].map(at);
  assert.deepEqual(clipToFrame([line], frame), [[at(7.7), at(7.75)], [at(7.72), at(7.71)]]);
  assert.deepEqual(clipToFrame([[7.9, 7.7, 7.9].map(at)], frame), [], 'a single point is no line');
  assert.deepEqual(clipToFrame([], frame), []);
});

test('runs grow lighter as days add up, never below 0.3', () => {
  assert.equal(runOpacity(1), 0.9);
  assert.equal(runOpacity(4), 0.45);
  assert.equal(runOpacity(30), 0.3);
});

test('the layers: grey pistes, the lifts, your runs in blue, your lifts dotted in ink', () => {
  const p = [{ lon: 1, lat: 1 }, { lon: 2, lat: 2 }];
  const sets = trackLineSets({ pistes: [{ difficulty: 'easy', points: p }, { difficulty: 'advanced', points: p }], lifts: [{ points: p }], runs: [p], rides: [p], dayCount: 4 });
  assert.deepEqual(sets.map(s => [s.stroke, Number(s.width), Number(s.opacity), s.dash ?? null, !!s.ink, s.lines.length]), [
    ['#C4C3BC', 1.2, 0.9, null, true, 2],
    ['#9A9A95', 1.25, 0.75, '.1 5', false, 1],
    ['#1237B0', 3.1, 0.45, null, true, 1],
    ['#1B1D21', 1.9, 0.9, '.1 5', false, 1],
  ]);
  assert.equal(sets[2].linejoin, 'round');
  assert.equal(new Set(sets.map(s => s.name)).size, 4, 'one class name each');
});

test('the numbers line', () => {
  assert.equal(numbersLine({ days: 4, km: 86.04, m: 14230 }), '4 DAYS · 86 KM · 14\u2009200 M');
  assert.equal(numbersLine({ days: 1, km: 7.46, m: 940 }), '1 DAY · 7.5 KM · 900 M');
  assert.equal(numbersLine({ days: 2, km: 123.4, m: 1000 }), '2 DAYS · 123 KM · 1\u2009000 M');
});

test('numbers: a FIT day gives the watch\'s totals, a GPX day its runs before trimming', () => {
  const fit = prepareDay({ date: '2026-01-13', points: skiPoints(), totals: { distance: 12500, descent: 2200 } });
  assert.deepEqual(panelNumbers([fit], panel, () => 1), { days: 1, km: 12.5, m: 2200 });
  const day = gpxDay(), n = panelNumbers([day], panel, () => 1);
  close(n.km, day.full.runs.reduce((t, r) => t + lengthM(r), 0) / 1000);
  close(n.m, day.full.runs.reduce((t, r) => t + r[0].alt - r.at(-1).alt, 0));
  assert.ok(n.m > 700 && n.m < 810, `two laps of 400 m: ${n.m}`);
});

test('numbers: a drive home out of the map is not skied', () => {
  const points = skiPoints(), last = points.at(-1), skied = panelNumbers([gpxDay()], panel, () => 1);
  // 1 km steps north-east at 72 km/h, 5 m down each: leaves the frame after about 8 km
  for (let k = 1; k <= 100; k++) for (let j = 0; j < 10; j++) {
    const d = (k - 1 + (j + 1) / 10);
    points.push({ lon: last.lon + d * 0.0129, lat: last.lat, alt: last.alt - d * 5, t: last.t + d * 50 });
  }
  const n = panelNumbers([prepareDay({ date: 'x', points, totals: null })], panel, () => 1);
  assert.ok(n.km - skied.km < 9, `${n.km} km, ${skied.km} skied`);
  assert.ok(n.m - skied.m < 50, `${n.m} m, ${skied.m} skied`);
});

test('numbers: a run that ends higher than it began takes nothing off', () => {
  const run = (a, b) => [{ lon: 7.7, lat: 46, alt: a }, { lon: 7.7, lat: 46.001, alt: b }];
  const day = { date: 'x', totals: null, full: { runs: [run(2000, 1900), run(1900, 1950)], lifts: [] } };
  assert.equal(panelNumbers([day], panel, () => 1).m, 100);
});

test('numbers: two recordings on one date are one day with both distances', () => {
  const am = prepareDay({ date: '2026-01-12', points: skiPoints(), totals: { distance: 5000, descent: 800 } });
  const pm = prepareDay({ date: '2026-01-12', points: skiPoints(), totals: { distance: 7000, descent: 900 } });
  assert.deepEqual(panelNumbers([am, pm], panel, () => 1), { days: 1, km: 12, m: 1700 });
});

test('numbers: a day on two maps gives each only the runs drawn on it, even with totals', () => {
  const day = prepareDay({ date: 'x', points: [...skiPoints({ laps: 2 }), ...skiPoints({ lon: 7.9, t0: skiPoints()[0].t + 7200, laps: 2 })], totals: { distance: 99000, descent: 9000 } });
  const n = panelNumbers([day], panel, () => 2), clipped = clipToFrame(day.drawn.runs, frame);
  assert.ok(clipped.length && clipped.length < day.drawn.runs.length);
  close(n.km, clipped.reduce((t, r) => t + lengthM(r), 0) / 1000);
  assert.ok(n.m > 0 && n.m < 900);
  assert.equal(n.days, 1);
});

test('amounts are written as on the poster', () => {
  assert.deepEqual(amounts({ km: 12.34, m: 3456 }), { km: '12.3', m: '3\u2009500' });
  assert.deepEqual(amounts({ km: 1234.5, m: 40 }), { km: '1\u2009235', m: '0' });
});
