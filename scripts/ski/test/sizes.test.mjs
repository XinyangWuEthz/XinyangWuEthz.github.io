import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JPEG_BYTES_PER_PX, FONT_BYTES, jpegBytes, svgBytes, sizeHint } from '../../../src/lib/atlas/sizes.mjs';
import { FONT_FILES } from '../../../src/lib/atlas/browser/app.mjs';

test('JPEG size hints: an A2 poster and a phone screen', () => {
  assert.equal(JPEG_BYTES_PER_PX, 0.18);
  assert.equal(sizeHint(jpegBytes({ width: 4961, height: 7016 })), 'about 6 MB');
  assert.equal(sizeHint(jpegBytes({ width: 1080, height: 1920 })), 'under 1 MB');
});

test('an SVG is the preview, the fonts and the prints at their engraving scale', () => {
  const prints = new Map([['a', { png: 'x'.repeat(100), paper: 'y'.repeat(50) }]]);
  assert.equal(svgBytes({ previewLength: 1000, prints, scales: new Map([['a', 4]]) }), 1000 + FONT_BYTES + 600);
  assert.equal(svgBytes({ previewLength: 1000, prints, scales: new Map() }), 1000 + FONT_BYTES + 150, 'scale 2 unless said otherwise');
});

test('FONT_BYTES is the base64 size of the three embedded fonts', () => {
  const files = Object.values(FONT_FILES);
  assert.equal(files.length, 3);
  const real = files.reduce((t, f) => t + 4 * Math.ceil(fs.statSync(`public${f}`).size / 3), 0);
  assert.ok(Math.abs(FONT_BYTES - real) <= 0.01 * real, `${FONT_BYTES} vs ${real}`);
});
