// Run/lift split by climb rate, path breaks on GPS gaps, run count.
import { LIFT_CLIMB_MPS, LIFT_WINDOW, GAP_M, GAP_S, MIN_RUN_DROP_M, TRIM_M } from './style.mjs';

export function haversineM(a, b) {
  const R = 6371000, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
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
    // no shared boundary point: segments cannot be chained back into one day's trail
    if (isLift[k] !== curLift) { flush(); cur = [p]; curLift = isLift[k]; continue; }
    cur.push(p);
  }
  flush();
  return { runs, lifts };
}

export function countRuns(runs, minDrop = MIN_RUN_DROP_M) {
  return runs.filter(s => s[0].alt - s[s.length - 1].alt >= minDrop).length;
}

// Drop the first and last `metres` of a day's track, so it never starts or ends at a lodging.
export function trimEnds(points, metres = TRIM_M) {
  const from = [0];
  for (let k = 1; k < points.length; k++) from.push(from[k - 1] + haversineM(points[k - 1], points[k]));
  const total = from[from.length - 1];
  return points.filter((_, k) => from[k] >= metres && total - from[k] >= metres);
}

// As trimEnds, but in a straight line from the first and the last point: a watch left on indoors wanders, and
// would use up the metres along the track before the way to the door is cut. Nothing is left of a day that
// never gets that far from its ends.
export function leaveEnds(points, metres = TRIM_M) {
  const n = points.length, away = (p, end) => haversineM(p, end) >= metres;
  let a = 0, b = n - 1;
  while (a < n && !away(points[a], points[0])) a++;
  while (b >= a && !away(points[b], points[n - 1])) b--;
  return points.slice(a, b + 1);
}
