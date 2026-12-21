// What the Atlas draws of one day: its points without the 300 m around its start and end, split into runs and lifts.
import { splitRunsLifts, leaveEnds } from '../../src/lib/atlas/segments.mjs';

export function drawnDay(allPoints) {
  const points = leaveEnds(allPoints);
  return { points, ...splitRunsLifts(points) };
}
