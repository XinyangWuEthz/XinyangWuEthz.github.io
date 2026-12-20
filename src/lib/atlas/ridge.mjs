// Engraved views of the local terrain, not elevation profiles of the ski
// tracks. Width and relief are in metres. Pure: the Atlas build and the poster
// worker both draw with it. At scale k the drawing has k× the pixels, so every
// pixel-space quantity below is measured in scale-1 pixels (x/k, y/k).

import { summitGrid } from './terrain.mjs';

// Summit coordinates from the Atlas build config and osm-peaks/. Keep the framing and
// texture stable even when the regions are reordered by days skied.
export const VIEWS = {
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
export const W = 760, H = 380;
const TILT = 0.16;
const mix = (a, b, t) => a + (b - a) * t;
const smooth = t => t * t * (3 - 2 * t);
const fade = t => smooth(Math.max(0, Math.min(1, t)));
function checkScale(scale) {
  if (!Number.isInteger(scale) || scale < 1) throw new Error(`ridge scale must be a positive integer, got ${scale}`);
}

// Locate the highest sample near the labelled summit (or inside the central
// part of a new region's largest panel). Interpolate in camera coordinates.
export function project({ data, w, h, mPerUnit }, radius, bearing) {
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

export function sampleFloor(height, width) {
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

// Camera x in metres (0 at the summit, positive to the right) of pixel column
// px at scale k; summitColumn is where that is 0, the camera's centre.
export const columnX = (px, width, scale = 1) => (px / scale - (W - 1) / 2) * width / W;
export const summitColumn = (scale = 1) => scale * (W - 1) / 2;

// Scan from the summit towards the viewer. Nearer faces overwrite farther
// ones, leaving each pixel's visible depth and the outline of every column.
export function projectFaces({ height, peak, width, relief }, { scale = 1 } = {}) {
  checkScale(scale);
  const w = W * scale, h = H * scale;
  const depth = new Float32Array(w * h).fill(NaN), outline = new Uint16Array(w).fill(h);
  for (let px = 0; px < w; px++) {
    const u = columnX(px, width, scale);
    let lastY = NaN, lastD;
    for (let j = -0.071 * W; j <= 0.62 * W; j += 0.64 / scale) {
      const d = j * width / W, z = height(u, d);
      if (!Number.isFinite(z)) continue;
      const rock = texture(u * 0.018, d * 0.009) * 17 + texture(u * 0.046, d * 0.024) * 6.2;
      const row = (peak - z + d * TILT + rock) * h / relief;
      const start = Math.max(0, Math.ceil(lastY)), end = Math.min(h - 1, Math.floor(row));
      if (start <= end) outline[px] = Math.min(outline[px], start);
      for (let py = start; py <= end; py++) {
        depth[px + py * w] = mix(lastD, d, (py - lastY) / (row - lastY || 1));
      }
      lastY = row; lastD = d;
    }
  }
  return { depth, outline };
}

// Returns the ink and the paper silhouette as one alpha byte per pixel, and the
// outline: the first drawn row of every column (height when the column is empty).
// voids marks, one byte per pixel, where the silhouette reaches below the ridge
// line but no face was drawn: under the terrain's near edge, inside the fade.
// The Atlas lays paper there too (mist); the poster keeps it clear (ridgeJob).
export function engrave(view, { scale = 1 } = {}) {
  checkScale(scale);
  const { height, width, relief, seed } = view;
  const w = W * scale, h = H * scale;
  const { depth, outline } = projectFaces(view, { scale });
  const ink = new Uint8Array(w * h), silhouette = new Uint8Array(w * h), voids = new Uint8Array(w * h);
  const rand = random(21 + seed);
  // Neighbours one and two scale-1 pixels away: above, right, left, two above.
  const neighbours = [-w * scale, scale, -scale, -2 * w * scale];
  for (let py = 0; py < h; py++) for (let px = 0; px < w; px++) {
    if (py < outline[px] - scale) continue;
    const x = px / scale, y = py / scale;
    const k = px + w * py, d = depth[k], edge = Math.min(x, W - x) / W;
    silhouette[k] = Math.round(255 * fade(edge / 0.16) * fade((H - y) / (0.26 * H)));
    if (!Number.isFinite(d)) { if (py >= outline[px]) voids[k] = 1; continue; }
    const u = columnX(px, width, scale), v = d * TILT - y * relief / H;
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
    for (const offset of neighbours) {
      if (!Number.isFinite(depth[k + offset]) || d - depth[k + offset] > 160) value += 0.45 / 4;
    }
    if (outline[px] >= py - scale) value = Math.max(0.47 + 0.15 * paper, value);
    if (py >= outline[px] && py < outline[px] + scale) value = 0.9;
    const opacity = fade((value + 0.038) * 0.96) * fade(edge / 0.18) * fade((H - y) / (0.41 * H));
    ink[k] = Math.round(255 * opacity);
    silhouette[k] = Math.max(ink[k], silhouette[k]);
  }
  return { ink, silhouette, voids, outline, width: w, height: h };
}

// Choosing a view for any resort in the world. A panel's summit comes from a
// hand-set Atlas view inside its box, else its best named peak, else the
// highest terrain in the box (boxSummit). ridgeView then frames it.
const TILE = 256, LABEL_REACH = 300, REFINE = 300, ATLAS_REFINE = 180;
const BEARINGS = Array.from({ length: 16 }, (_, i) => i * 22.5);
const inBox = (p, b) => p.lon >= b.w && p.lon <= b.e && p.lat >= b.s && p.lat <= b.n;
const metres = (a, b) => Math.hypot((a.lon - b.lon) * 111320 * Math.cos(a.lat * Math.PI / 180), (a.lat - b.lat) * 110574);
const byName = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const prominence = p => (Number.isFinite(p.prominence ?? null) ? p.prominence : null);

// Largest prominence first; then wikidata; then the highest ele; then by name.
function rankPeaks(a, b) {
  const pa = prominence(a), pb = prominence(b);
  if ((pa === null) !== (pb === null)) return pa === null ? 1 : -1;
  if (pa !== pb) return pb - pa;
  if (Boolean(a.wikidata) !== Boolean(b.wikidata)) return a.wikidata ? -1 : 1;
  if (a.alt !== b.alt) return b.alt - a.alt;
  return byName(a.name, b.name);
}

/**
 * → { source: 'view', view, name, alt } | { source: 'peak', lat, lon, name, alt } | { source: 'terrain' }.
 * A view's name and alt come from the nearest named peak within 300 m of it (null if none).
 */
export function chooseSummit({ box, peaks, views = VIEWS }) {
  const named = (peaks ?? []).filter(p => p && Number.isFinite(p.lat) && Number.isFinite(p.lon) && inBox(p, box));
  const centre = { lat: (box.s + box.n) / 2, lon: (box.w + box.e) / 2 };
  const inside = Object.entries(views).filter(([, v]) => inBox(v, box))
    .sort(([ka, a], [kb, b]) => metres(a, centre) - metres(b, centre) || byName(ka, kb));
  if (inside.length) {
    const view = inside[0][1];
    const label = named.filter(p => metres(p, view) <= LABEL_REACH).sort((a, b) => metres(a, view) - metres(b, view))[0];
    return { source: 'view', view, name: label?.name ?? null, alt: label?.alt ?? null };
  }
  const best = named.filter(p => Number.isFinite(p.alt)).sort(rankPeaks)[0];
  if (best) return { source: 'peak', lat: best.lat, lon: best.lon, name: best.name, alt: best.alt };
  return { source: 'terrain' };
}

// The summit sits just below the top edge: the height drawn there is the
// summit's plus 4 % of the relief (at least 40 m, so the rock texture on a
// gentle dome stays under it), and the valley is cropped by the fade, as on
// the Atlas. Relief = 0.85 × the visible relief, at least 300 m. Terrain
// behind or beside the summit (or the rock texture) can still rise past the
// top edge; then the relief grows in 15 % steps (at most 8), which lifts the
// top with it, until no column is clipped.
const top = (elevation, relief) => elevation + Math.max(0.04 * relief, 40);
function fitRelief(height, elevation, visible, width) {
  const clipped = relief => Math.min(...projectFaces({ height, peak: top(elevation, relief), width, relief }).outline) < 1;
  let relief = Math.max(300, 0.85 * visible);
  for (let step = 0; step < 8 && clipped(relief); step++) relief *= 1.15;
  return relief;
}

// One framing attempt at this width: null when the floor is not finite.
function frame(grid, summit, width) {
  const hand = summit.source === 'view' ? summit.view : null;
  if (hand) {
    // The Atlas look: its own bearing and relief, summit on the top edge.
    const camera = project(grid, ATLAS_REFINE / grid.mPerUnit, hand.bearing);
    if (!camera) return undefined;
    if (!Number.isFinite(sampleFloor(camera.height, width))) return null;
    return { height: camera.height, peak: camera.peak, relief: hand.relief, bearing: hand.bearing, elevation: camera.peak };
  }
  let best = null;
  for (const bearing of BEARINGS) {
    const camera = project(grid, REFINE / grid.mPerUnit, bearing);
    if (!camera) return undefined;
    const floor = sampleFloor(camera.height, width), visible = camera.peak - floor;
    if (Number.isFinite(floor) && (!best || visible > best.visible)) best = { ...camera, bearing, floor, visible };
  }
  if (!best) return null;
  const relief = fitRelief(best.height, best.peak, best.visible, width);
  return { height: best.height, peak: top(best.peak, relief), relief, bearing: best.bearing, elevation: best.peak };
}

/**
 * The engrave input for one panel, or null when the terrain is missing.
 * grid: a summitGrid (z12) centred on the summit, radius at least the width.
 * Returns { height, peak, width, relief, seed, bearing, elevation, name, alt }:
 * peak is the height drawn at the top edge (engrave's input), elevation the
 * summit's terrain height, alt the label's height (the peak's ele if named).
 * A hand-set view keeps its width, bearing, relief and seed; missing terrain
 * narrows any view by 0.75, at most twice.
 */
export function ridgeView({ summit, grid, width = 6000, seed }) {
  const hand = summit.source === 'view' ? summit.view : null;
  if (hand) ({ width, seed } = hand);
  for (let attempt = 0; attempt <= 2; attempt++, width *= 0.75) {
    const view = frame(grid, summit, width);
    if (view === undefined) return null;
    if (view) return { ...view, width, seed, name: summit.name ?? null, alt: summit.alt ?? Math.round(view.elevation) };
  }
  return null;
}

const mercX = (lon, n) => (lon + 180) / 360 * n;
const mercY = (lat, n) => { const r = lat * Math.PI / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n; };
const unmercX = (x, n) => x / n * 360 - 180;
const unmercY = (y, n) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / n))) * 180 / Math.PI;
const boxHalf = (box, n) => Math.max(mercX(box.e, n) - mercX(box.w, n), mercY(box.s, n) - mercY(box.n, n)) / 2;

/** The finest z ≤ 12 at which a square grid covering the box stays within 512 samples across. */
export function boxZoom(box) {
  for (let z = 12; z > 0; z--) if (2 * (Math.ceil(boxHalf(box, TILE * 2 ** z)) + 2) + 1 <= 512) return z;
  return 0;
}

/** Summit rule 3: the highest terrain sample inside the box, as { lat, lon }, or null. getTile(tx, ty, z). */
export function boxSummit(box, getTile) {
  const z = boxZoom(box), n = TILE * 2 ** z;
  const lat = unmercY((mercY(box.s, n) + mercY(box.n, n)) / 2, n), lon = (box.w + box.e) / 2;
  const mPerUnit = 40075016.69 * Math.cos(lat * Math.PI / 180) / n;
  const grid = summitGrid({ lat, lon }, boxHalf(box, n) * mPerUnit, (tx, ty) => getTile(tx, ty, z), z);
  let top = -Infinity, best = null;
  for (let j = 0; j < grid.h; j++) {
    const la = unmercY(grid.y0 + j + 0.5, n);
    if (la < box.s || la > box.n) continue;
    for (let i = 0; i < grid.w; i++) {
      const lo = unmercX(grid.x0 + i + 0.5, n), v = grid.data[j * grid.w + i];
      if (lo >= box.w && lo <= box.e && v > top) { top = v; best = { lat: la, lon: lo }; }
    }
  }
  return best;
}

/** A stable 32-bit hash (FNV-1a) of a panel key: the texture seed. */
export function seedFor(key) {
  let h = 2166136261;
  for (const ch of String(key)) {
    const c = ch.codePointAt(0);
    for (const byte of c < 128 ? [c] : new TextEncoder().encode(ch)) h = Math.imul(h ^ byte, 16777619);
  }
  return h >>> 0;
}
