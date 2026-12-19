// Offline illustrations for the index. These are views of the local terrain,
// not elevation profiles of the ski tracks. Width and relief are in metres.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { summitGrid } from '../../src/lib/atlas/terrain.mjs';
import { diskTiles } from './tiles.mjs';

// Summit coordinates from config.mjs and osm-peaks/. Keep the framing and
// texture stable even when the regions are reordered by days skied.
const views = {
  'mattertal-saastal': { lat: 45.9764, lon: 7.6586, width: 5300, bearing: 70, relief: 1800, seed: 0 }, // Matterhorn
  innsbruck: { lat: 46.9643116, lon: 11.1537965, width: 6300, bearing: 295, relief: 1060, seed: 1 }, // Zuckerhütl
  'trois-vallees': { lat: 45.3041651, lon: 6.6134691, width: 5220, bearing: 305, relief: 910, seed: 2 }, // Mont du Borgne
  anniviers: { lat: 46.1682158, lon: 7.518985, width: 5850, bearing: 345, relief: 1094, seed: 3 }, // Becs de Bosson
  oberwallis: { lat: 46.4284104, lon: 7.7441713, width: 5200, bearing: 289, relief: 1383, seed: 4 }, // Hockenhorn
  'gstaad-villars': { lat: 46.30442, lon: 7.190368, width: 6800, bearing: 198, relief: 1575, seed: 5 }, // Sommet des Diablerets
  haslital: { lat: 46.7606419, lon: 8.2626841, width: 6000, bearing: 234, relief: 1255, seed: 6 }, // Glogghüs
  praettigau: { lat: 46.851139, lon: 9.723619, width: 5300, bearing: 148, relief: 1019, seed: 7 }, // Mattjisch Horn
  verbier: { lat: 46.0809572, lon: 7.3186695, width: 5650, bearing: 275, relief: 1282, seed: 8 }, // Mont Fort
};
const W = 760, H = 380, TILT = 0.16;
const mix = (a, b, t) => a + (b - a) * t;
const smooth = t => t * t * (3 - 2 * t);
const fade = t => smooth(Math.max(0, Math.min(1, t)));

// Locate the highest sample near the labelled summit (or inside the central
// part of a new region's largest panel). Interpolate in camera coordinates.
function project({ data, w, h, mPerUnit }, radius, bearing) {
  let peak = -Infinity, cx, cy;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const z = data[j * w + i];
    if (z > peak && Math.hypot(i - (w - 1) / 2, j - (h - 1) / 2) < radius) {
      peak = z; cx = i; cy = j;
    }
  }
  if (!Number.isFinite(peak)) return null;
  // On an uncurated panel the highest sample may lie on a rising hillside.
  // Look back at it from the lowest of the four surrounding viewpoints.
  if (bearing == null) {
    const k = cy * w + cx, step = Math.floor(radius);
    const heights = [-w, 1, w, -1].map(offset => data[k + offset * step]);
    bearing = 90 * heights.indexOf(Math.min(...heights));
  }
  const c = Math.cos(bearing * Math.PI / 180) / mPerUnit, s = Math.sin(bearing * Math.PI / 180) / mPerUnit;
  function height(x, d) {
    const u = cx - c * x + s * d, v = cy - s * x - c * d;
    const i = Math.floor(u), j = Math.floor(v), k = j * w + i;
    if (i < 0 || j < 0 || i + 1 >= w || j + 1 >= h) return NaN;
    return mix(mix(data[k], data[k + 1], u - i), mix(data[k + w], data[k + w + 1], u - i), v - j);
  }
  return { peak, height };
}

function selectView(id, panel, tileDir) {
  const view = views[id];
  if (view) {
    const grid = summitGrid(view, view.width, diskTiles(tileDir, 12, { allowMissing: true }));
    const camera = project(grid, 180 / grid.mPerUnit, view.bearing);
    // Ignore small holes in the outer fade; never draw a missing valley.
    if (camera && Number.isFinite(sampleFloor(camera.height, view.width))) return { ...view, ...camera };
    console.warn(`ridge ${id}: incomplete summit tiles, using panel terrain`);
  }
  const size = Math.min(panel.w, panel.h);
  const camera = project(panel, size * 0.18);
  const width = size * panel.mPerUnit * 0.48;
  const relief = Math.max(300, (camera.peak - sampleFloor(camera.height, width)) * 0.85);
  return { ...camera, width, relief, seed: 0 };
}

function sampleFloor(height, width) {
  let low = Infinity;
  for (let i = -9; i <= 9; i++) for (let j = -1; j <= 11; j++) {
    low = Math.min(low, height(i * width / 20, j * width / 20));
  }
  return low;
}

// Seeded paper grain and interpolated noise at several scales. Larger features
// follow the rock face in metres, while the fine lines sit on the printed page.
function random(seed) {
  return () => ((seed = Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
}
const samples = Float32Array.from({ length: 256 ** 2 }, random(21));
function noise(x, y) {
  const i = Math.floor(x), j = Math.floor(y), a = smooth(x - i), b = smooth(y - j);
  const k = (i & 255) + ((j & 255) << 8);
  return mix(mix(samples[k], samples[(k + 1) & 65535], a),
    mix(samples[(k + 256) & 65535], samples[(k + 257) & 65535], a), b) - 0.5;
}
function texture(x, y) {
  return noise(x, y) * 1.4 + noise(x * 2.1, y * 1.9) * 0.85 + noise(x * 4.2, y * 4.15) * 0.6
    + noise(x * 8.9, y * 8.6) * 0.44 + noise(x * 17, y * 18.6) * 0.29;
}

// Scan from the summit towards the viewer. Nearer faces overwrite farther
// ones, leaving each pixel's visible depth and the outline of every column.
function projectFaces({ height, peak, width, relief }) {
  const depth = new Float32Array(W * H).fill(NaN), outline = new Uint16Array(W).fill(H);
  for (let x = 0; x < W; x++) {
    const u = (x - (W - 1) / 2) * width / W;
    let lastY = NaN, lastD;
    for (let j = -0.071 * W; j <= 0.62 * W; j += 0.64) {
      const d = j * width / W, z = height(u, d);
      if (!Number.isFinite(z)) continue;
      const rock = texture(u * 0.018, d * 0.009) * 17 + texture(u * 0.046, d * 0.024) * 6.2;
      const row = (peak - z + d * TILT + rock) * H / relief;
      const start = Math.max(0, Math.ceil(lastY)), end = Math.min(H - 1, Math.floor(row));
      if (start <= end) outline[x] = Math.min(outline[x], start);
      for (let y = start; y <= end; y++) {
        depth[x + y * W] = mix(lastD, d, (y - lastY) / (row - lastY || 1));
      }
      lastY = row; lastD = d;
    }
  }
  return { depth, outline };
}

function engrave(view) {
  const { height, width, relief, seed } = view;
  const { depth, outline } = projectFaces(view);
  const ink = Buffer.alloc(W * H), silhouette = Buffer.alloc(W * H);
  const rand = random(21 + seed);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (y < outline[x] - 1) continue;
    const k = x + W * y, d = depth[k], edge = Math.min(x, W - x) / W;
    silhouette[k] = Math.round(255 * fade(edge / 0.16) * fade((H - y) / (0.26 * H)));
    if (!Number.isFinite(d)) continue;
    const u = (x - (W - 1) / 2) * width / W, v = d * TILT - y * relief / H;
    // Oblique light on the local slope, blended with a broader gradient.
    const slopeX = (height(u + 24, d) - height(u - 24, d)) / 48;
    const slopeD = (height(u, d + 24) - height(u, d - 24)) / 48;
    if (!Number.isFinite(slopeX + slopeD)) continue;
    const gradX = (height(u + 68, d) - height(u - 68, d)) / 136;
    const gradD = (height(u, d + 68) - height(u, d - 68)) / 136;
    const t = texture((x + seed * 72) * 0.038, d * 0.005), dirt = texture(x * 0.065, y * 0.066);
    const cliff = texture(x * 0.03 - u * 0.001 + y * 0.008, d * 0.002 + y * 0.006);
    const nx = 0.37 * slopeX + 0.63 * (gradX || 0) + cliff * 0.26 + t * 0.13;
    const nd = 0.3 * slopeD + 0.7 * (gradD || 0) + dirt * 0.12;
    const light = (nx * 0.93 + 0.5 - nd * 0.035) / Math.hypot(1, nx, nd);
    const shade = fade((0.75 - light) * 1.04), steep = fade((Math.hypot(nx, nd) - 0.28) * 1.75);
    const paper = rand() - 0.5, grain = 0.69 * paper + 0.67 * noise(x * 0.32, y * 0.45) + 0.33 * noise(x * 0.168, y * 0.133);
    const rough = 0.45 * texture(x * 0.03 + seed, y * 0.021) + 0.65 * t + 0.68 * dirt;
    let value = 0.056 + 0.54 * shade + (0.056 + shade * 0.29) * steep + 0.175 * rough + grain * 0.39;
    const stripe = x * 0.24 + 0.071 * y + 0.14 * texture(x * 0.017, d * 0.004) + 0.045 * dirt + 0.085 * t + d * 0.006;
    value += 0.18 * Math.sin(stripe * Math.PI * 2) + 0.15 * noise(x * 0.4, y * 0.07);
    value += (fade((Math.cos(v * 0.154 + 0.69 * t + 0.46 * dirt) - 0.48) * 2) - 0.31) * 0.075;
    for (const offset of [-W, 1, -1, -2 * W]) {
      if (!Number.isFinite(depth[k + offset]) || d - depth[k + offset] > 160) value += 0.45 / 4;
    }
    if (outline[x] >= y - 1) value = Math.max(0.47 + 0.15 * paper, value);
    if (y === outline[x]) value = 0.9;
    const opacity = fade((value + 0.038) * 0.96) * fade(edge / 0.18) * fade((H - y) / (0.41 * H));
    ink[k] = Math.round(255 * opacity);
    silhouette[k] = Math.max(ink[k], silhouette[k]);
  }
  return { ink, silhouette };
}

function mask(alpha, file) {
  return sharp({ create: { width: W, height: H, channels: 3, background: '#000' } })
    .joinChannel(alpha, { raw: { width: W, height: H, channels: 1 } })
    .webp({ lossless: true, effort: 5 }).toFile(file);
}

export async function writeRidge(id, panel, tileDir, outDir) {
  const { ink, silhouette } = engrave(selectView(id, panel, tileDir));
  fs.mkdirSync(outDir, { recursive: true });
  await mask(ink, path.join(outDir, `${id}.webp`));
  await mask(silhouette, path.join(outDir, `${id}-silhouette.webp`));
}
