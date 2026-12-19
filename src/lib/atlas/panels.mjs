// Map panel frames: pad each ski area, enforce a minimum size, merge overlapping frames.
import { PANEL_MARGIN_M, MIN_PANEL_M } from './style.mjs';

const mPerDegLon = lat => 111320 * Math.cos(lat * Math.PI / 180);
const M_PER_DEG_LAT = 110574;

function pad(b) {
  const lat = (b.n + b.s) / 2;
  const dLon = PANEL_MARGIN_M / mPerDegLon(lat), dLat = PANEL_MARGIN_M / M_PER_DEG_LAT;
  let { w, e, s, n } = { w: b.w - dLon, e: b.e + dLon, s: b.s - dLat, n: b.n + dLat };
  const minLon = MIN_PANEL_M / mPerDegLon(lat), minLat = MIN_PANEL_M / M_PER_DEG_LAT;
  if (e - w < minLon) { const c = (e + w) / 2; w = c - minLon / 2; e = c + minLon / 2; }
  if (n - s < minLat) { const c = (n + s) / 2; s = c - minLat / 2; n = c + minLat / 2; }
  return { resorts: [b.resort], w, e, s, n };
}

const overlaps = (a, b) => a.w < b.e && b.w < a.e && a.s < b.n && b.s < a.n;

// Merges frames that overlap, one pair at a time, until none do; keeps the order the merge leaves.
export function mergeOverlapping(boxes) {
  const panels = [...boxes];
  for (let merged = true; merged;) {
    merged = false;
    outer: for (let i = 0; i < panels.length; i++) for (let j = i + 1; j < panels.length; j++) {
      if (!overlaps(panels[i], panels[j])) continue;
      const a = panels[i], b = panels[j];
      panels[i] = { resorts: [...a.resorts, ...b.resorts], w: Math.min(a.w, b.w), e: Math.max(a.e, b.e), s: Math.min(a.s, b.s), n: Math.max(a.n, b.n) };
      panels.splice(j, 1);
      merged = true;
      break outer;
    }
  }
  return panels;
}

export function framePanels(resortBoxes) {
  return mergeOverlapping(resortBoxes.map(pad)).sort((a, b) => (a.w + a.e) - (b.w + b.e));
}
