// Poster model: which picks share a panel, the statistics row, per-map scale rules.
import { mergeOverlapping } from './panels.mjs';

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
