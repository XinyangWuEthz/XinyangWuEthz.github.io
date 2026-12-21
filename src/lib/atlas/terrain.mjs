// Terrain for one map panel: elevation grid, contours, hillshade, standalone SVG.
// Pure: tiles come in through a getter, so this runs in Node and in the browser.
import { contours as d3contours } from 'd3-contour';
import { makeProjection } from './project.mjs';
import { M_PER_UNIT, CONTOUR_STEP } from './style.mjs';

const TILE = 256;
const mercX = (lon, n) => (lon + 180) / 360 * n;
const mercY = (lat, n) => { const r = lat * Math.PI / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n; };
const tileRange = (b, z) => {
  const n = 2 ** z;
  return { x0: Math.floor(mercX(b.w, n)), x1: Math.floor(mercX(b.e, n)), y0: Math.floor(mercY(b.n, n)), y1: Math.floor(mercY(b.s, n)) };
};

export function tilesFor(bbox, z) {
  const { x0, x1, y0, y1 } = tileRange(bbox, z);
  const out = [];
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) out.push({ z, x, y });
  return out;
}

// Reveal a margin around a route using only the tiles for the public resort.
// Whole cells keep both grids registered. Reserve a pixel for interpolation.
export function reliefFrame({ frame, box, w, h, mPerUnit, refLat, zoom }) {
  const { x0, x1, y0, y1 } = tileRange(box, zoom), scale = TILE * 2 ** zoom;
  const proj = makeProjection({ lat: frame.n, lon: frame.w }, mPerUnit, refLat);
  const lon = x => x / scale * 360 - 180;
  const lat = y => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / scale))) * 180 / Math.PI;
  const [left, top] = proj.toXY(lon(x0 * TILE + 1), lat(y0 * TILE + 1));
  const [right, bottom] = proj.toXY(lon((x1 + 1) * TILE - 1), lat((y1 + 1) * TILE - 1));
  const pad = (room, target) => Math.max(0, Math.floor(Math.min(room, target)));
  const x = pad(-left, w * 0.16), y = pad(-top, h * 0.1);
  const [west, north] = proj.toLonLat(-x, -y);
  const [east, south] = proj.toLonLat(w + pad(right - w, w * 0.16) - 0.5, h + pad(bottom - h, h * 0.1) - 0.5);
  return { frame: { w: west, n: north, e: east, s: south }, core: { x, y, w, h } };
}

function blur3(data, w, h) {
  const out = new Float32Array(data.length);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    let s = 0, c = 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const a = i + di, b = j + dj;
      if (a < 0 || b < 0 || a >= w || b >= h) continue;
      s += data[b * w + a]; c++;
    }
    out[j * w + i] = s / c;
  }
  return out;
}

// getTile(tx, ty) -> RGBA tile or null. Missing tiles read as NaN when allowMissing, else throw.
function tileReader(getTile, z, allowMissing = false) {
  const tiles = new Map();
  const tile = (tx, ty) => {
    const key = `${tx}_${ty}`;
    if (!tiles.has(key)) {
      const d = getTile(tx, ty) ?? null;
      if (!d && !allowMissing) throw new Error(`missing terrain tile ${z}/${tx}/${ty}`);
      tiles.set(key, d);
    }
    return tiles.get(key);
  };
  return (gx, gy) => {
    const tx = Math.floor(gx / TILE), ty = Math.floor(gy / TILE);
    const d = tile(tx, ty), k = ((gy - ty * TILE) * TILE + (gx - tx * TILE)) * 4;
    if (!d) return NaN;
    return d[k] * 256 + d[k + 1] + d[k + 2] / 256 - 32768;
  };
}

// Native, unblurred samples for ridge illustrations. The view can extend
// outside the panel's cached tiles, so leave gaps explicit for the renderer.
// Sample (i, j) is global pixel (x0 + i, y0 + j) at zoom z.
export function summitGrid({ lat, lon }, radius, getTile, z = 12) {
  const scale = TILE * 2 ** z;
  const mPerUnit = 40075016.69 * Math.cos(lat * Math.PI / 180) / scale;
  const half = Math.ceil(radius / mPerUnit) + 1, w = 2 * half + 1;
  const x0 = Math.floor(mercX(lon, scale)) - half, y0 = Math.floor(mercY(lat, scale)) - half;
  const at = tileReader(getTile, z, true);
  const data = new Float32Array(w * w);
  for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) data[j * w + i] = at(x0 + i, y0 + j);
  return { w, h: w, mPerUnit, data, x0, y0, z };
}

export function elevationGrid(frame, getTile, z = 12, { mPerUnit = M_PER_UNIT, refLat = frame.n } = {}) {
  const n = 2 ** z;
  const proj = makeProjection({ lat: frame.n, lon: frame.w }, mPerUnit, refLat);
  const [W, H] = proj.toXY(frame.e, frame.s);
  const w = Math.ceil(W), h = Math.ceil(H);
  const at = tileReader(getTile, z);
  const data = new Float32Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const [lon, lat] = proj.toLonLat(i + 0.5, j + 0.5);
    const fx = mercX(lon, n) * TILE - 0.5, fy = mercY(lat, n) * TILE - 0.5;
    const x0 = Math.floor(fx), y0 = Math.floor(fy), ax = fx - x0, ay = fy - y0;
    data[j * w + i] = (at(x0, y0) * (1 - ax) + at(x0 + 1, y0) * ax) * (1 - ay)
      + (at(x0, y0 + 1) * (1 - ax) + at(x0 + 1, y0 + 1) * ax) * ay;
  }
  return { w, h, mPerUnit, data: blur3(data, w, h) };
}

export function sampleGrid(grid, x, y) {
  const i = Math.floor(x), j = Math.floor(y);
  if (i < 0 || j < 0 || i >= grid.w || j >= grid.h) return NaN;
  return grid.data[j * grid.w + i];
}

const r1 = v => Math.round(v * 10) / 10 + 0;
function ringToD(ring, minStep = 3) {
  if (ring.length < 6) return '';
  let d = `M${r1(ring[0][0])} ${r1(ring[0][1])}`, last = ring[0];
  for (let k = 1; k < ring.length; k++) {
    const p = ring[k];
    if (Math.hypot(p[0] - last[0], p[1] - last[1]) < minStep && k !== ring.length - 1) continue;
    d += `L${r1(p[0])} ${r1(p[1])}`; last = p;
  }
  return d;
}

export function contourPaths(grid, step = CONTOUR_STEP, minStep = 3) {
  let min = Infinity, max = -Infinity;
  for (const v of grid.data) { if (v < min) min = v; if (v > max) max = v; }
  const levels = [];
  for (let l = 500; l <= 4800; l += step) if (l > min && l <= max) levels.push(l);
  const cs = d3contours().size([grid.w, grid.h]).thresholds(levels)(Array.from(grid.data));
  return cs.flatMap(c => c.coordinates.flatMap(poly => poly.map(r => ringToD(r, minStep)))).join('');
}

/** Outline of land (elevation above sea level) as one path, for the Europe locator. */
export function landPath(grid, minStep = 1) {
  const [land] = d3contours().size([grid.w, grid.h]).thresholds([0.5])(Array.from(grid.data));
  return land.coordinates.flatMap(poly => poly.map(r => ringToD(r, minStep))).join('');
}

// exaggerate: slope factor; coarse grids average slopes away, so the overview raises it.
export function hillshade(grid, exaggerate = 1.4) {
  const { w, h, data } = grid;
  const g = (a, b) => data[Math.min(h - 1, Math.max(0, b)) * w + Math.min(w - 1, Math.max(0, a))];
  const az = 315 * Math.PI / 180, alt = 45 * Math.PI / 180, cell = grid.mPerUnit ?? M_PER_UNIT;
  const alpha = new Float32Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const dzdx = ((g(i + 1, j - 1) + 2 * g(i + 1, j) + g(i + 1, j + 1)) - (g(i - 1, j - 1) + 2 * g(i - 1, j) + g(i - 1, j + 1))) / (8 * cell);
    const dzdy = ((g(i - 1, j + 1) + 2 * g(i, j + 1) + g(i + 1, j + 1)) - (g(i - 1, j - 1) + 2 * g(i, j - 1) + g(i + 1, j - 1))) / (8 * cell);
    const slope = Math.atan(exaggerate * Math.hypot(dzdx, dzdy));
    const aspect = Math.atan2(dzdy, -dzdx);
    const hs = Math.max(0, Math.min(1, Math.cos(alt) * Math.cos(slope) + Math.sin(alt) * Math.sin(slope) * Math.cos(az - Math.PI / 2 - aspect)));
    alpha[j * w + i] = Math.pow(1 - hs, 1.25) * 255;
  }
  const W = Math.ceil(w / 2), H = Math.ceil(h / 2);
  const rgba = new Uint8ClampedArray(W * H * 4);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    let s = 0, c = 0;
    for (let dj = 0; dj < 2; dj++) for (let di = 0; di < 2; di++) {
      const a = 2 * i + di, b = 2 * j + dj;
      if (a < w && b < h) { s += alpha[b * w + a]; c++; }
    }
    rgba.set([40, 44, 52, Math.round(s / c)], (j * W + i) * 4);
  }
  return { width: W, height: H, rgba };
}

// fade: the feathered edge, in map units (inset of the clear area, blur radius).
export function terrainSvg({ w, h, core, contours, shadeHref, shadeOpacity = 0.06, fade = { inset: 70, blur: 38 }, line = { width: 0.75, opacity: 0.85 } }) {
  // One drawing supports both the ordinary map and the wider relief on
  // alternating rows. The default view and fade still match the line map.
  const full = { x: 0, y: 0, w, h }, view = core ?? full;
  const mask = (id, b) => `<mask id="${id}" maskUnits="userSpaceOnUse" x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}">`
    + `<rect x="${b.x + fade.inset}" y="${b.y + fade.inset}" width="${b.w - 2 * fade.inset}" height="${b.h - 2 * fade.inset}" fill="#fff" filter="url(#feather)"/></mask>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${view.w} ${view.h}" width="${view.w}" height="${view.h}">`
    + `<defs><filter id="feather" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="${fade.blur}"/></filter>`
    + mask('fade', view) + (core ? mask('wide', full) : '') + '</defs>'
    + `<g mask="url(#fade)"${core ? ` transform="translate(${-core.x} ${-core.y})"` : ''}>`
    + `<image href="${shadeHref}" width="${w}" height="${h}" preserveAspectRatio="none" opacity="${shadeOpacity}"/>`
    + `<path d="${contours}" fill="none" stroke="#D0D0CA" stroke-width="${line.width}" stroke-opacity="${line.opacity}" vector-effect="non-scaling-stroke"/>`
    + `</g></svg>`;
}
