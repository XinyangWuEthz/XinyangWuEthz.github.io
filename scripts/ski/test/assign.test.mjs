import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assignResort } from '../assign.mjs';
import { regions } from '../config.mjs';

test('assigns the nearest resort', () => {
  const pts = [{ lon: 7.93, lat: 46.10 }, { lon: 7.92, lat: 46.11 }, { lon: 7.94, lat: 46.09 }];
  assert.deepEqual(assignResort('a1', pts, regions), { regionId: 'mattertal-saastal', resort: 'Saas-Fee' });
});

test('refuses an unknown place, naming the activity', () => {
  assert.throws(() => assignResort('a2', [{ lon: 9.0, lat: 45.0 }], regions), /Activity a2: nearest resort .* km away/);
});

test('a day at an unconfigured resort near a configured one is refused (Davos vs Fideriser Heuberge)', () => {
  const davos = Array.from({ length: 50 }, (_, k) => ({ lon: 9.81 + (k % 5) * 0.004, lat: 46.83 + Math.floor(k / 5) * 0.002 }));
  assert.throws(() => assignResort('d1', davos, regions), /Activity d1: nearest resort Fideriser Heuberge .* km away/);
});
