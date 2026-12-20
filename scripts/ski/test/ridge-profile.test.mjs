import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ridgeProfile } from '../../../src/components/ski/ridgeProfile.mjs';

test('the skyline follows the summit and stops before the transparent foot', async () => {
  const line = await ridgeProfile('mattertal-saastal');
  const points = line.split(' ').map(pair => pair.split(',').map(Number));
  assert.ok(points.length > 80);
  assert.ok(points.every(([x, y], i) => x >= 0 && x <= 1000 && y >= 0 && y < 1000
    && (!i || x > points[i - 1][0])));
  assert.ok(points.some(([x, y]) => Math.abs(x - 500) < 40 && y < 20));
  // This particular print runs out of terrain before its right edge.
  assert.ok(points.at(-1)[0] < 950);
});
