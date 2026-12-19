import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeProjection } from '../../../src/lib/atlas/project.mjs';

test('origin maps to 0,0', () => {
  const p = makeProjection({ lat: 46, lon: 7.75 });
  assert.deepEqual(p.toXY(7.75, 46).map(v => Math.round(v) + 0), [0, 0]);
});

test('2800 m east is 100 units', () => {
  const p = makeProjection({ lat: 46, lon: 7.75 });
  const dLon = 2800 / (111320 * Math.cos(46 * Math.PI / 180));
  assert.ok(Math.abs(p.toXY(7.75 + dLon, 46)[0] - 100) < 0.5);
});

test('north is negative y and round-trips', () => {
  const p = makeProjection({ lat: 46, lon: 7.75 });
  const [x, y] = p.toXY(7.8, 46.05);
  assert.ok(y < 0);
  const [lon, lat] = p.toLonLat(x, y);
  assert.ok(Math.abs(lon - 7.8) < 1e-6 && Math.abs(lat - 46.05) < 1e-6);
});

test('metres per unit and the reference latitude can be chosen', () => {
  const p = makeProjection({ lat: 48, lon: 6 }, 500, 46);
  const dLon = 5000 / (111320 * Math.cos(46 * Math.PI / 180));
  assert.ok(Math.abs(p.toXY(6 + dLon, 48)[0] - 10) < 0.01);
  assert.ok(Math.abs(p.toXY(6, 48 - 5000 / 110574)[1] - 10) < 0.01);
  const [lon, lat] = p.toLonLat(...p.toXY(7.3, 46.2));
  assert.ok(Math.abs(lon - 7.3) < 1e-9 && Math.abs(lat - 46.2) < 1e-9);
});
