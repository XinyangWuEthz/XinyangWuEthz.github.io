import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { writeRidge } from '../ridges.mjs';
import { VIEWS, project, engrave } from '../../../src/lib/atlas/ridge.mjs';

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

// Hashes of scripts/ski/ridges.mjs's engraving of this view, taken before the
// code moved to src/lib/atlas/ridge.mjs: scale 1 must stay byte for byte.
const view = { ...project(panel, 201 * 0.18), width: 201 * 28 * 0.48, relief: 1500, seed: 3 };
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');

test('the shared engraving at scale 1 matches the Atlas output byte for byte', () => {
  const { ink, silhouette, outline, width, height } = engrave(view);
  assert.deepEqual([width, height], [760, 380]);
  assert.ok(ink instanceof Uint8Array && silhouette instanceof Uint8Array);
  assert.equal(sha(ink), '996b5b9893a42cbe255327677f9a625676765f456a05af4acb31e1e710cc3372');
  assert.equal(sha(silhouette), 'a96f0fe6b65a3b46fce5b412ec03b9f2ad48d4f89d6dfe081d4794d4722528f1');
  assert.equal(sha(new Uint8Array(outline.buffer)), '10ce4ade5d701d517ec56b489446b202dc3fda9fd1c5114957035bb91a4e9144');
});

test('at scale 2 the engraving is the same mountain at twice the resolution', () => {
  const one = engrave(view), two = engrave(view, { scale: 2 });
  assert.deepEqual([two.width, two.height, two.ink.length, two.outline.length], [1520, 760, 1520 * 760, 1520]);
  let close = 0;
  for (let x = 0; x < 760; x++) if (Math.abs(two.outline[2 * x] / 2 - one.outline[x]) <= 2) close++;
  assert.ok(close >= 0.95 * 760, `${close} of 760 columns within 2 rows`);
  assert.ok(two.ink.every((v, i) => v <= two.silhouette[i]));

  // Box the 2x print down to 760×380 and compare it with the 1x drawing.
  // Measured 12/2026: silhouette 0.42, ink 1.27, ink band -0.33, paper band
  // 6.69. Mutants that skip a divide (texture or noise in device pixels, a
  // fade, the edge share, outline thickness, neighbour offsets, the paper
  // floor or the skip margin) land at ≥ 1.76, ≥ 2.64, ≤ -2.26 or -6.28.
  const down = big => Float32Array.from({ length: 760 * 380 }, (_, k) => {
    const x = k % 760, i = 2 * x + 3040 * ((k - x) / 760);
    return (big[i] + big[i + 1] + big[i + 1520] + big[i + 1521]) / 4;
  });
  const silhouette = down(two.silhouette), ink = down(two.ink);
  let silMad = 0;
  for (let k = 0; k < 760 * 380; k++) silMad += Math.abs(silhouette[k] - one.silhouette[k]) / (760 * 380);
  assert.ok(silMad < 1, `silhouette differs by ${silMad} on average`);
  // The paper grain is drawn per device pixel, so compare ink over 8×8 blocks.
  let inkMad = 0;
  for (let y = 0; y < 376; y += 8) for (let x = 0; x < 760; x += 8) {
    let sum = 0;
    for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) sum += ink[x + i + 760 * (y + j)] - one.ink[x + i + 760 * (y + j)];
    inkMad += Math.abs(sum / 64) / (95 * 47);
  }
  assert.ok(inkMad < 2, `ink differs by ${inkMad} per 8×8 block`);
  // Along the outline: mean difference in the 8 rows from 2 above it. The 2x
  // outline sits up to half a row higher, so the paper band is positive.
  const band = (big, small) => {
    let sum = 0;
    for (let x = 0; x < 760; x++) {
      for (let y = Math.max(0, one.outline[x] - 2); y < Math.min(380, one.outline[x] + 6); y++) sum += big[x + 760 * y] - small[x + 760 * y];
    }
    return sum / 760 / 8;
  };
  const inkBand = band(ink, one.ink), paperBand = band(silhouette, one.silhouette);
  assert.ok(Math.abs(inkBand) < 1.3, `outline ink differs by ${inkBand}`);
  assert.ok(paperBand > 3 && paperBand < 10, `paper above the outline differs by ${paperBand}`);
});

test('the engraving scale must be a positive integer', () => {
  for (const scale of [0, -1, 1.5, NaN, '2']) assert.throws(() => engrave(view, { scale }), /positive integer/);
});

test('the nine hand-set Atlas views keep their framing', () => {
  assert.equal(Object.keys(VIEWS).length, 9);
  assert.deepEqual(VIEWS['mattertal-saastal'], { lat: 45.9764, lon: 7.6586, width: 5300, bearing: 70, relief: 1800, seed: 0 });
  assert.deepEqual(VIEWS.verbier, { lat: 46.0809572, lon: 7.3186695, width: 5650, bearing: 275, relief: 1282, seed: 8 });
});
