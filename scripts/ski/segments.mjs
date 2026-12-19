// Altitude cleaning, run/lift split by climb rate, path breaks on GPS gaps, run count.
import { ALT_TOLERANCE_M, LIFT_CLIMB_MPS, LIFT_WINDOW, GAP_M, GAP_S, MIN_RUN_DROP_M } from './config.mjs';

export function haversineM(a, b) {
  const R = 6371000, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function cleanAltitudes(points, maxLiftAlt, tol = ALT_TOLERANCE_M) {
  return points.filter(p => p.alt <= maxLiftAlt + tol);
}

export function splitRunsLifts(points, opts = {}) {
  const { climbMps = LIFT_CLIMB_MPS, window = LIFT_WINDOW, gapM = GAP_M, gapS = GAP_S } = opts;
  const n = points.length;
  const isLift = points.map((_, k) => {
    const lo = Math.max(0, k - window), hi = Math.min(n - 1, k + window);
    const dt = points[hi].t - points[lo].t || 1;
    return (points[hi].alt - points[lo].alt) / dt > climbMps;
  });
  const runs = [], lifts = [];
  let cur = [], curLift = null;
  const flush = () => { if (cur.length >= 2) (curLift ? lifts : runs).push(cur); };
  for (let k = 0; k < n; k++) {
    const p = points[k], prev = points[k - 1];
    const gap = prev && (haversineM(prev, p) > gapM || p.t - prev.t > gapS);
    if (gap) { flush(); cur = [p]; curLift = isLift[k]; continue; }
    if (isLift[k] !== curLift) { flush(); cur = prev ? [prev, p] : [p]; curLift = isLift[k]; continue; }
    cur.push(p);
  }
  flush();
  return { runs, lifts };
}

export function countRuns(runs, minDrop = MIN_RUN_DROP_M) {
  return runs.filter(s => s[0].alt - s[s.length - 1].alt >= minDrop).length;
}
