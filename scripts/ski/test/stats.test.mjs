import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localDate, seasonOf, summarise, toRoman } from '../stats.mjs';

test('local date uses Zurich time', () => assert.equal(localDate(Date.UTC(2026, 0, 2, 23, 30) / 1000), '2026-01-03'));

test('seasons', () => {
  assert.equal(seasonOf('2026-01-03'), '2025/26');
  assert.equal(seasonOf('2026-11-07'), '2026/27');
});

test('summarise counts distinct days', () => {
  const s = summarise([
    { date: '2026-01-03', descent: 1000.4, runs: 5, maxAlt: 3000 },
    { date: '2026-01-03', descent: 500, runs: 2, maxAlt: 3100 },
    { date: '2026-11-07', descent: 800, runs: 4, maxAlt: 2900 },
  ]);
  assert.deepEqual(s, { days: 2, runs: 11, descent: 2300, highest: 3100, seasons: ['2025/26', '2026/27'] });
});

test('roman', () => assert.equal([1, 4, 9].map(toRoman).join(' '), 'I IV IX'));
