import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localDate, seasonOf, summarise, toRoman } from '../stats.mjs';
import { skiTotals } from '../fit.mjs';

test('local date uses Zurich time', () => assert.equal(localDate(Date.UTC(2026, 0, 2, 23, 30) / 1000), '2026-01-03'));

test('seasons', () => {
  assert.equal(seasonOf('2026-01-03'), '2025/26');
  assert.equal(seasonOf('2026-11-07'), '2026/27');
});

test('Garmin totals include each ski session even after an empty first session', () => {
  assert.deepEqual(skiTotals([
    { sport: 'alpine_skiing', total_distance: 0 },
    { sport: 'alpine_skiing', total_distance: 12500.25, total_descent: 2200 },
    { sport: 'alpine_skiing', total_distance: 2500.5, total_descent: 550 },
    { sport: 'walking', total_distance: 800, total_descent: 24 },
  ]), { distance: 15000.75, descent: 2750 });
});

test('summarise counts distinct days and rounds distance after summing all recordings', () => {
  const s = summarise([
    { date: '2026-01-03', distance: 7000.4, descent: 1000.4, runs: 5, maxAlt: 3000 },
    { date: '2026-01-03', distance: 3000.4, descent: 500, runs: 2, maxAlt: 3100 },
    { date: '2026-11-07', distance: 4500, descent: 800, runs: 4, maxAlt: 2900 },
  ]);
  assert.deepEqual(s, { days: 2, runs: 11, distance: 14501, descent: 2300, highest: 3100, seasons: ['2025/26', '2026/27'] });
});

test('roman', () => assert.equal([1, 4, 9].map(toRoman).join(' '), 'I IV IX'));
