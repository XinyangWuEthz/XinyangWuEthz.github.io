// Matching ski days to resorts, on the real resort index with synthetic points.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { matchDay, autoPicks } from '../../../src/lib/atlas/match.mjs';

const { resorts } = JSON.parse(fs.readFileSync(new URL('../../../public/ski/make/resorts.json', import.meta.url), 'utf8'));
const nameOf = id => resorts.find(r => r.id === id)?.name;
const names = ids => ids.map(nameOf);
// n points in a fixed 20 × 10 pattern within ±0.01° of a spot
const spot = (lon, lat, n = 200) => Array.from({ length: n }, (_, k) => ({ lon: lon - 0.01 + (k % 20) / 19 * 0.02, lat: lat - 0.01 + (Math.floor(k / 20) % 10) / 9 * 0.02 }));
const road = ([x0, y0], [x1, y1], n) => Array.from({ length: n }, (_, k) => ({ lon: x0 + (k + 1) / n * (x1 - x0), lat: y0 + (k + 1) / n * (y1 - y0) }));

const SPOTS = [
  [9.855, 46.775, 'Jakobshorn'], [9.805, 46.835, 'Parsenn'], [9.82, 46.74, 'Rinerhorn'], [11.755, 46.545, 'Val Gardena'],
  [11.90, 46.55, 'Alta Badia'], [10.135, 47.215, 'Lech/Zürs'], [6.64, 45.405, 'Courchevel'], [6.58, 45.39, 'Méribel'],
  [13.38, 47.335, 'Flachau'], [6.69, 45.51, 'La Plagne'], [140.685, 42.86, 'Niseko United'], [-106.36, 39.61, 'Vail'],
];
for (const [lon, lat, name] of SPOTS) {
  test(`a day at ${name} goes to ${name}`, () => {
    const { ids, options } = matchDay(spot(lon, lat), resorts);
    assert.equal(nameOf(ids[0]), name, `options: ${names(options).join(', ')}`);
    assert.equal(ids.length, 1);
    assert.equal(options[0], ids[0], 'the pick is the best option');
  });
}

test('the other areas that hold the day are offered; a day at sea has none', () => {
  assert.ok(names(matchDay(spot(9.855, 46.775), resorts).options).includes('Parsenn'));
  assert.deepEqual(matchDay(spot(-30, 40), resorts), { ids: [], options: [] });
  assert.deepEqual(matchDay([], resorts), { ids: [], options: [] });
});

test('a day across resorts gets both when no area holds it whole', () => {
  const day = [...spot(11.755, 46.545), ...spot(11.90, 46.55)];
  const { ids, options } = matchDay(day, resorts.filter(r => r.name !== 'Dolomiti Superski'));
  assert.deepEqual(names(ids).sort(), ['Alta Badia', 'Val Gardena']);
  assert.deepEqual(options, []);
});

test('a drive home adds no resort', () => {
  const vail = [-106.36, 39.61], denver = [-104.99, 39.74];
  assert.deepEqual(names(matchDay([...spot(...vail, 170), ...road(vail, denver, 30)], resorts).ids), ['Vail']);
  // at 75 % no box holds the day: the areas beside the road hold less than a tenth of it each, so they add nothing
  assert.deepEqual(names(matchDay([...spot(...vail, 150), ...road(vail, denver, 50)], resorts).ids), ['Vail']);
});

test('automatic picks: the resorts with the most days, in order of first date, beside the manual ones', () => {
  // r1 … r11, skied from day 1 to 11; r10 and r11 twice more
  const days = Array.from({ length: 11 }, (_, i) => ({ date: `2026-01-${String(i + 1).padStart(2, '0')}`, resorts: [`r${i + 1}`] }));
  days.push(...['r10', 'r11'].flatMap(id => ['2026-02-01', '2026-02-02'].map(date => ({ date, resorts: [id] }))));
  days.push({ date: '2026-01-07', resorts: ['r7'] });   // the same date again is not another day
  const { add, left } = autoPicks({ days, manualIds: ['r1', 'other'], dismissedIds: ['r2'], max: 9 });
  assert.deepEqual(add, ['r3', 'r4', 'r5', 'r6', 'r7', 'r10', 'r11']);
  assert.deepEqual(left, ['r8', 'r9']);
});

test('automatic picks: a day at two resorts counts for both; no free place leaves all out', () => {
  const days = [{ date: '2026-01-02', resorts: ['a', 'b'] }, { date: '2026-01-01', resorts: ['b'] }];
  assert.deepEqual(autoPicks({ days, manualIds: [], dismissedIds: [], max: 9 }), { add: ['b', 'a'], left: [] });
  assert.deepEqual(autoPicks({ days, manualIds: ['x', 'y'], dismissedIds: [], max: 2 }), { add: [], left: ['b', 'a'] });
  assert.deepEqual(autoPicks({ days: [], manualIds: [], dismissedIds: [], max: 9 }), { add: [], left: [] });
});
