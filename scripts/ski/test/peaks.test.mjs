import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cacheCovers } from '../peaks.mjs';

test('a peak cache is reused only for frames inside the area it was fetched for', () => {
  const cache = { bbox: { w: 7.0, e: 7.2, s: 46.0, n: 46.2 }, peaks: [] };
  assert.equal(cacheCovers(cache, { w: 7.05, e: 7.15, s: 46.05, n: 46.15 }), true);
  assert.equal(cacheCovers(cache, { w: 6.95, e: 7.15, s: 46.05, n: 46.15 }), false);
  assert.equal(cacheCovers([{ name: 'legacy' }], { w: 7.05, e: 7.15, s: 46.05, n: 46.15 }), false);
});
