// Poster model: which picks share a panel, the statistics row, overview mode, per-map scale rules.
import { mergeOverlapping } from './panels.mjs';
import { landPath } from './terrain.mjs';
import { PALETTE } from './style.mjs';

const M_PER_DEG_LAT = 110574;
const EQUATOR_M = 40075016.69;
const MAX_ZOOM = 12;
const OVERVIEW_KM_LIMIT = 800;

const toBox = e => ({ w: e.box[0], s: e.box[1], e: e.box[2], n: e.box[3] });
const area = b => (b.e - b.w) * (b.n - b.s);

function sizeM(b) {
  const lat = (b.s + b.n) / 2;
  return { w: (b.e - b.w) * 111320 * Math.cos(lat * Math.PI / 180), h: (b.n - b.s) * M_PER_DEG_LAT };
}
const longSideM = b => { const { w, h } = sizeM(b); return Math.max(w, h); };

/** Coarsest z ≤ 12 whose terrarium cell (at the box's middle latitude) is no larger than mPerUnit. */
function zoomFor(box, mPerUnit) {
  const cos = Math.cos((box.s + box.n) / 2 * Math.PI / 180);
  for (let z = 0; z < MAX_ZOOM; z++) if (EQUATOR_M * cos / (256 * 2 ** z) <= mPerUnit) return z;
  return MAX_ZOOM;
}

const stepFor = (steps, min) => steps.find(s => s >= min);

/** Picks → panels: entries whose boxes overlap share one; panels in pick order of their first entry. */
export function groupPicks(entries) {
  const merged = mergeOverlapping(entries.map(e => ({ resorts: [e], ...toBox(e) })));
  const rank = new Map(entries.map((e, i) => [e, i]));
  return merged
    .map(m => ({ entries: [...m.resorts].sort((a, b) => rank.get(a) - rank.get(b)), box: { w: m.w, s: m.s, e: m.e, n: m.n } }))
    .sort((a, b) => rank.get(a.entries[0]) - rank.get(b.entries[0]));
}

/** Resort count, piste km and top height; a resort ≥ 80 % inside a larger picked one is skipped. */
export function posterStats(entries) {
  const boxes = entries.map(toBox);
  const kept = entries.filter((_, i) => !boxes.some((o, j) => {
    if (j === i || area(o) <= area(boxes[i])) return false;
    const b = boxes[i];
    const iw = Math.min(b.e, o.e) - Math.max(b.w, o.w), ih = Math.min(b.n, o.n) - Math.max(b.s, o.s);
    return iw > 0 && ih > 0 && iw * ih >= 0.8 * area(b);
  }));
  const km = kept.reduce((t, e) => t + Object.values(e.km ?? {}).reduce((a, b) => a + b, 0), 0);
  return { resorts: kept.length, pisteKm: Math.round(km), top: Math.max(...kept.map(e => e.top)) };
}

/** 'none' for one pick, 'outline' when the frame of all boxes exceeds 800 km either way, else 'terrain'. */
export function overviewMode(entries) {
  if (entries.length <= 1) return 'none';
  const boxes = entries.map(toBox);
  const frame = { w: Math.min(...boxes.map(b => b.w)), e: Math.max(...boxes.map(b => b.e)), s: Math.min(...boxes.map(b => b.s)), n: Math.max(...boxes.map(b => b.n)) };
  const { w, h } = sizeM(frame);
  return Math.max(w, h) > OVERVIEW_KM_LIMIT * 1000 ? 'outline' : 'terrain';
}

export function panelScale(box) {
  const mPerUnit = Math.max(28, longSideM(box) / 700);
  return { mPerUnit, zoom: zoomFor(box, mPerUnit), step: stepFor([50, 100, 200, 250, 500, 1000], 1.5 * mPerUnit) ?? 1000 };
}

export function overviewScale(frame) {
  const mPerUnit = longSideM(frame) / 1000;
  return { mPerUnit, zoom: zoomFor(frame, mPerUnit), step: stepFor([250, 500, 1000, 2000], 0.5 * mPerUnit) ?? 2000 };
}

/** Land outline of a low-zoom grid, styled like the Atlas locator, as a nestable SVG sized to the grid. */
export function outlineSvg(grid) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${grid.w} ${grid.h}"><path d="${landPath(grid)}" fill="${PALETTE.pencil}" fill-opacity=".6"/></svg>`;
}
