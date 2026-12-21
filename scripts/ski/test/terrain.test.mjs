import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PNG } from 'pngjs';
import { elevationGrid, contourPaths, hillshade, reliefFrame, terrainSvg, sampleGrid, tilesFor } from '../../../src/lib/atlas/terrain.mjs';
import { diskTiles, pngDataUrl } from '../tiles.mjs';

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
  const g = elevationGrid(frame, diskTiles(dir, 12));
  assert.ok(g.w > 100, `w ${g.w}`);
  assert.ok(Math.abs(g.data[(g.h >> 1) * g.w + (g.w >> 1)] - 2000) < 0.5);
});

test('wider relief uses the original tiles and preserves the elevation at each map point', () => {
  const zoom = 12, options = { mPerUnit: 28, refLat: frame.n };
  const tile = new Uint8ClampedArray(256 * 256 * 4);
  for (let i = 0; i < 256 * 256; i++) tile.set([136, (i % 256 + (i >> 8)) % 256, 0, 255], i * 4);
  const available = tilesFor(frame, zoom);
  const getTile = (x, y) => available.some(t => t.x === x && t.y === y) ? tile : null;
  const grid = elevationGrid(frame, getTile, zoom, options);
  const { frame: extra, core } = reliefFrame({ frame, box: frame, w: grid.w, h: grid.h, zoom, ...options });
  const wide = elevationGrid(extra, getTile, zoom, options);
  assert.ok(wide.w > grid.w && wide.h > grid.h);
  for (const x of [1, 100, grid.w - 2]) for (const y of [1, 100, grid.h - 2]) {
    assert.equal(sampleGrid(wide, core.x + x, core.y + y), sampleGrid(grid, x, y));
  }
});

test('a cone has one ring per level', () => {
  const w = 200, h = 200;
  const data = new Float32Array(w * h).map((_, i) => Math.max(2010, 2990 - Math.hypot(i % w - 100, Math.floor(i / w) - 100) * 10));
  const d = contourPaths({ w, h, data });
  assert.equal((d.match(/M/g) || []).length, 19);
});

test('elevationGrid reads elevation from an in-memory tile getter', () => {
  const tile = new Uint8Array(256 * 256 * 4);
  for (let i = 0; i < 256 * 256; i++) tile.set([131, 232, 0, 255], i * 4); // 1000 m
  const g = elevationGrid(frame, () => tile);
  for (const v of g.data) assert.ok(Math.abs(v - 1000) < 0.5);
});

test('tilesFor lists exactly the tiles covering a bbox', () => {
  // Web Mercator tile indices, written out independently of the module.
  const tx = (lon, z) => Math.floor((lon + 180) / 360 * 2 ** z);
  const ty = (lat, z) => { const r = lat * Math.PI / 180; return Math.floor((1 - Math.asinh(Math.tan(r)) / Math.PI) / 2 * 2 ** z); };
  const boxes = [
    [frame, 12],
    [{ w: 7.0, e: 8.5, s: 45.5, n: 46.5 }, 10], // several tiles in each direction
  ];
  for (const [box, z] of boxes) {
    const x0 = tx(box.w, z), x1 = tx(box.e, z), y0 = ty(box.n, z), y1 = ty(box.s, z);
    const got = tilesFor(box, z);
    assert.equal(got.length, (x1 - x0 + 1) * (y1 - y0 + 1));
    assert.ok(got.every(t => t.z === z));
    assert.deepEqual(new Set(got.map(t => `${t.x}/${t.y}`)).size, got.length);
    assert.deepEqual([Math.min(...got.map(t => t.x)), Math.max(...got.map(t => t.x))], [x0, x1]);
    assert.deepEqual([Math.min(...got.map(t => t.y)), Math.max(...got.map(t => t.y))], [y0, y1]);
  }
  const big = tilesFor(boxes[1][0], 10);
  assert.ok(new Set(big.map(t => t.x)).size > 1 && new Set(big.map(t => t.y)).size > 1);
  // Hand-fixed: the 6 km frame at z12 spans x 2135-2136, y 1456-1457.
  assert.deepEqual(tilesFor(frame, 12).map(t => `${t.x}/${t.y}`).sort(), ['2135/1456', '2135/1457', '2136/1456', '2136/1457']);
});

test('hillshade is a half-size raw RGBA image', () => {
  const s = hillshade({ w: 101, h: 60, data: new Float32Array(101 * 60).fill(1500) });
  assert.deepEqual([s.width, s.height, s.rgba.length], [51, 30, 51 * 30 * 4]);
});

test('hillshade returns raw pixels and pngDataUrl encodes them as before', () => {
  const w = 301, h = 187;
  const data = new Float32Array(w * h).map((_, i) => 2000 + 400 * Math.sin((i % w) / 17) * Math.cos(Math.floor(i / w) / 23) + (i % 7));
  const want = fs.readFileSync(new URL('./fixtures/hillshade-6km.txt', import.meta.url), 'utf8');
  assert.equal(pngDataUrl(hillshade({ w, h, mPerUnit: 20, data })), want);
});

test('terrain svg has viewBox, mask and contours', () => {
  const s = terrainSvg({ w: 300, h: 200, contours: 'M0 0L1 1', shadeHref: 'data:image/png;base64,eA==' });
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
  const svg = terrainSvg({ w: 400, h: 300, contours: 'M0 0L1 1', shadeHref: '', fade: { inset: 30, blur: 15 } });
  assert.match(svg, /<rect x="30" y="30" width="340" height="240"/);
  assert.match(svg, /stdDeviation="15"/);
});
