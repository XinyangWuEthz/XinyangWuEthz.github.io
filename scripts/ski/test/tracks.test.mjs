// Your runs and lifts as map layers, and the numbers under a resort's name; synthetic tracks only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prepareDay, clipToFrame, runOpacity, trackLineSets, panelNumbers, numbersLine } from '../../../src/lib/atlas/tracks.mjs';
import { splitRunsLifts, trimEnds, haversineM } from '../../../src/lib/atlas/segments.mjs';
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
  assert.deepEqual(day.trimmed, trimEnds(points));
  assert.deepEqual(day.drawn, splitRunsLifts(trimEnds(points)));
  assert.ok(day.drawn.runs.flat().length < day.full.runs.flat().length);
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
