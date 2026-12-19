import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { writeRidge } from '../ridges.mjs';

// A single synthetic mountain, no recorded activities or elevation tiles.
const w = 241, h = 201;
const data = Float32Array.from({ length: w * h }, (_, i) =>
  3200 - Math.hypot(i % w - 120, Math.floor(i / w) - 100) * 16);
const panel = { w, h, mPerUnit: 28, data };

test('new regions and missing summit tiles produce stable black alpha masks from the panel', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ridges-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const out = path.join(dir, 'ridges');
  const warning = t.mock.method(console, 'warn', () => {});
  await writeRidge('new-region', panel, dir, out);
  assert.equal(warning.mock.callCount(), 0);
  await writeRidge('mattertal-saastal', panel, dir, out);
  assert.match(warning.mock.calls[0].arguments[0], /incomplete summit tiles/);

  async function readMask(suffix) {
    const read = id => fs.readFileSync(path.join(out, id + suffix));
    const file = read('new-region');
    assert.deepEqual(file, read('mattertal-saastal'));
    const { data, info } = await sharp(file).raw().toBuffer({ resolveWithObject: true });
    assert.deepEqual([info.width, info.height, info.channels], [760, 380, 4]);
    assert.ok(data.every((v, i) => i % 4 === 3 || v === 0));
    return data.filter((_, i) => i % 4 === 3);
  }
  const ink = await readMask('.webp'), silhouette = await readMask('-silhouette.webp');
  assert.equal(silhouette[0], 0);
  assert.equal(silhouette[190 * 760 + 380], 255);
  assert.ok(ink.some(v => v > 0 && v < 255));
  assert.ok(ink.every((v, i) => v <= silhouette[i]));
  assert.ok(ink.some((v, i) => v < silhouette[i]));
});
