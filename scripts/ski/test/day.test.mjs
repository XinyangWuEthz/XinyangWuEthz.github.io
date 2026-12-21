// The Atlas must not draw the way to the door. Synthetic tracks only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drawnDay } from '../day.mjs';
import { haversineM } from '../../../src/lib/atlas/segments.mjs';

const M = 1 / 111195; // degrees of latitude per metre
const DOOR = { lon: 7.7, lat: 46 };

// Three laps of a 1.5 km slope that starts 900 m north of the door, a 900 m walk to the door, then an hour
// indoors with the position wandering a few metres. One point every 5 s.
function eveningAtTheDoor() {
  const points = [];
  const add = (north, alt, east = 0) => points.push({
    lon: DOOR.lon + east * M, lat: DOOR.lat + north * M, alt, t: points.length * 5,
  });
  for (let lap = 0; lap < 3; lap++) {
    for (let k = 0; k < 100; k++) add(900 + 15 * k, 2000 + 5 * k);          // lift
    for (let k = 0; k < 50; k++) add(2400 - 30 * k, 2500 - 10 * k);         // run
  }
  for (let k = 0; k <= 120; k++) add(900 - 7.5 * k, 2000);                  // walk
  for (let k = 1; k <= 720; k++) add(Math.cos(k * 2.3) * 3, 2000, Math.sin(k * 1.7) * 3); // indoors
  return points;
}

const nearestToDoor = day => Math.min(...[...day.runs, ...day.lifts, day.points].flat().map(p => haversineM(p, DOOR)));

test('a watch left on indoors in the evening: nothing is drawn within 300 m of the door', () => {
  const day = drawnDay(eveningAtTheDoor());
  assert.ok(day.runs.flat().length > 100 && day.lifts.flat().length > 250, 'the laps stay');
  const nearest = nearestToDoor(day);
  assert.ok(nearest > 290, `drawn ${Math.round(nearest)} m from the door`);
});

test('a watch started indoors in the morning: nothing is drawn within 300 m of the door', () => {
  const evening = eveningAtTheDoor();
  const day = drawnDay(evening.map((p, k) => ({ ...evening[evening.length - 1 - k], t: p.t })));
  assert.ok(day.points.length > 400, 'the laps stay');
  const nearest = nearestToDoor(day);
  assert.ok(nearest > 290, `drawn ${Math.round(nearest)} m from the door`);
});
