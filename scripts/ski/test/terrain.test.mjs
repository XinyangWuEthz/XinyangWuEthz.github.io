import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PNG } from 'pngjs';
import { elevationGrid, contourPaths, hillshadePng, terrainSvg, sampleGrid } from '../terrain.mjs';

// 6 x 6 km around 46.0 N, 7.75 E
const dLon = 3000 / (111320 * Math.cos(46 * Math.PI / 180)), dLat = 3000 / 110574;
const frame = { w: 7.75 - dLon, e: 7.75 + dLon, s: 46 - dLat, n: 46 + dLat };

function writeConstantTiles(dir, f, elev, z = 12) {
  const n = 2 ** z;
  const tx = lon => Math.floor((lon + 180) / 360 * n);
  const ty = lat => { const r = lat * Math.PI / 180; return Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n); };
  const v = elev + 32768, R = Math.floor(v / 256), G = Math.floor(v % 256), B = Math.round((v % 1) * 256);
  for (let x = tx(f.w); x <= tx(f.e); x++) for (let y = ty(f.n); y <= ty(f.s); y++) {
    const png = new PNG({ width: 256, height: 256 });
    for (let i = 0; i < 256 * 256; i++) png.data.set([R, G, B, 255], i * 4);
    fs.writeFileSync(path.join(dir, `${z}_${x}_${y}.png`), PNG.sync.write(png));
  }
}

test('a constant 2000 m tile gives a flat grid', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tiles-'));
  writeConstantTiles(dir, frame, 2000);
  const g = elevationGrid(frame, dir);
  assert.ok(g.w > 100, `w ${g.w}`);
  assert.ok(Math.abs(g.data[(g.h >> 1) * g.w + (g.w >> 1)] - 2000) < 0.5);
});

test('a cone has one ring per level', () => {
  const w = 200, h = 200;
  const data = new Float32Array(w * h).map((_, i) => Math.max(2010, 2990 - Math.hypot(i % w - 100, Math.floor(i / w) - 100) * 10));
  const d = contourPaths({ w, h, data });
  assert.equal((d.match(/M/g) || []).length, 19);
});

test('hillshade is a half-size PNG', () => {
  const png = PNG.sync.read(hillshadePng({ w: 101, h: 60, data: new Float32Array(101 * 60).fill(1500) }));
  assert.deepEqual([png.width, png.height], [51, 30]);
});

test('terrain svg has viewBox, mask and contours', () => {
  const s = terrainSvg({ w: 300, h: 200, contours: 'M0 0L1 1', shadePng: Buffer.from('x') });
  assert.match(s, /viewBox="0 0 300 200"/);
  assert.match(s, /<mask/);
  assert.match(s, /stroke="#D0D0CA"/);
});

test('sampleGrid reads the cell under a point and NaN outside', () => {
  const g = { w: 3, h: 2, data: Float32Array.from([1, 2, 3, 4, 5, 6]) };
  assert.equal(sampleGrid(g, 2.4, 1.9), 6);
  assert.ok(Number.isNaN(sampleGrid(g, 3.5, 0)));
});

test('terrainSvg fade can be narrowed', () => {
  const svg = terrainSvg({ w: 400, h: 300, contours: 'M0 0L1 1', shadePng: Buffer.from([]), fade: { inset: 30, blur: 15 } });
  assert.match(svg, /<rect x="30" y="30" width="340" height="240"/);
  assert.match(svg, /stdDeviation="15"/);
});
