// Poster model: which picks share a panel, the statistics row, per-map scale rules.
import { mergeOverlapping } from './panels.mjs';
import { boundsOf } from './overview.mjs';
import { clipToFrame } from './tracks.mjs';

const M_PER_DEG_LAT = 110574;
const EQUATOR_M = 40075016.69;
const MAX_ZOOM = 12;

const toBox = e => ({ w: e.box[0], s: e.box[1], e: e.box[2], n: e.box[3] });
const area = b => (b.e - b.w) * (b.n - b.s);

function sizeM(b) {
  const lat = (b.s + b.n) / 2;
  return { w: (b.e - b.w) * 111320 * Math.cos(lat * Math.PI / 180), h: (b.n - b.s) * M_PER_DEG_LAT };
}
const longSideM = b => { const { w, h } = sizeM(b); return Math.max(w, h); };

// A short run still gets some surrounding terrain. Shift the crop at an edge
// instead of cutting the run or extending the public resort box.
function windowAround(mid, length, lo, hi) {
  if (length >= hi - lo) return [lo, hi];
  const start = Math.max(lo, Math.min(mid - length / 2, hi - length));
  return [start, Math.min(hi, start + length)];
}

// Keep only extents between re-plans. Unpacking a whole season on every name
// edit or day reordering would otherwise revisit every recorded point.
const extents = new WeakMap();
function trackBounds(drawn, box) {
  const cached = extents.get(drawn);
  if (cached && ['w', 'e', 's', 'n'].every(k => cached.box[k] === box[k])) return cached.bounds;
  function* visible() {
    for (const lines of [drawn.runs, drawn.lifts]) {
      for (const segment of clipToFrame(lines, box)) yield* segment;
    }
  }
  const bounds = boundsOf(visible());
  extents.set(drawn, { box, bounds });
  return bounds;
}

/** The local view of a panel. Fit all days' visible runs and rides to about half
 *  the map's long dimension. Totals alone never zoom a map. */
export function posterFrame({ box, entries }, days) {
  const tracked = new Set();
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const day of days) {
    if (!day.drawn || !entries.some(entry => day.resorts.includes(entry.id))) continue;
    const b = trackBounds(day.drawn, box);
    if (!Number.isFinite(b.w)) continue;
    w = Math.min(w, b.w); e = Math.max(e, b.e);
    s = Math.min(s, b.s); n = Math.max(n, b.n);
    for (const id of day.resorts) tracked.add(id);
  }
  if (!tracked.size) return box;
  const side = Math.max(4000, 2 * longSideM({ w, e, s, n }));
  const lonM = 111320 * Math.cos((s + n) / 2 * Math.PI / 180);
  [w, e] = windowAround((w + e) / 2, side / lonM, box.w, box.e);
  [s, n] = windowAround((s + n) / 2, side / M_PER_DEG_LAT, box.s, box.n);
  // Neighbouring resorts may share a panel. Keep the entire area of any
  // untracked resort the visitor also chose, including a CSV-only resort.
  for (const entry of entries) if (!tracked.has(entry.id)) {
    const b = toBox(entry);
    w = Math.min(w, b.w); e = Math.max(e, b.e);
    s = Math.min(s, b.s); n = Math.max(n, b.n);
  }
  return { w, e, s, n };
}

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

export function panelScale(box) {
  const mPerUnit = Math.max(28, longSideM(box) / 700);
  return { mPerUnit, zoom: zoomFor(box, mPerUnit), step: stepFor([50, 100, 200, 250, 500, 1000], 1.5 * mPerUnit) ?? 1000 };
}
