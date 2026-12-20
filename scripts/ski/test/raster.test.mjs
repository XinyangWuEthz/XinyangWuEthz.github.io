import test from 'node:test';
import assert from 'node:assert/strict';
import { pngSize } from '../../../src/lib/atlas/browser/raster.mjs';

test('pngSize scales a big poster down to the pixel budget, keeping the aspect', () => {
  const { width, height } = pngSize(4961, 7016, { maxPixels: 16_000_000 });
  assert.ok(Number.isInteger(width) && Number.isInteger(height));
  assert.ok(width * height <= 16_000_000);
  assert.ok(Math.abs(width / height - 4961 / 7016) / (4961 / 7016) < 0.001);
});

test('pngSize leaves a poster within the budget unchanged', () => {
  assert.deepEqual(pngSize(4961, 7016, { maxPixels: 36_000_000 }), { width: 4961, height: 7016 });
});
