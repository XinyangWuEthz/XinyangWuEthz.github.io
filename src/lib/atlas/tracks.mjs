// The visitor's own days on a poster map: their runs and the lifts they rode over grey pistes, and the numbers
// line under the resort's name (days, km skied, metres of descent).
import { PALETTE } from './style.mjs';
import { LIFT_LAYER, runLayer } from './lines.mjs';
import { haversineM, splitRunsLifts, leaveEnds } from './segments.mjs';

/** Adds what drawing and counting need: full (runs and lifts of the whole track, for the numbers), trimmed (the
 *  points without the 300 m around its start and end, so no lodging is drawn or matched) and drawn (its runs and lifts). */
export function prepareDay(day) {
  const trimmed = leaveEnds(day.points);
  return { ...day, full: splitRunsLifts(day.points), trimmed, drawn: splitRunsLifts(trimmed) };
}

// A line's points as numbers in one array, 24 bytes each; as an object each takes over 100. Reads like a list of
// points, made one at a time.
class PackedLine {
  constructor(points) { this.numbers = Float64Array.from(points.flatMap(p => [p.lon, p.lat, p.alt])); }
  * [Symbol.iterator]() {
    const n = this.numbers;
    for (let k = 0; k < n.length; k += 3) yield { lon: n[k], lat: n[k + 1], alt: n[k + 2] };
  }
}

/** A prepared day for keeping: only what drawing and counting still read, packed, so a season fits in a phone's
 *  memory. points: the first and the last one (when it was, for isDuplicate). full: no runs where the watch's totals
 *  are used instead. */
export function compactDay({ points, trimmed, full, drawn, ...day }) {
  const pack = lines => lines.map(l => new PackedLine(l));
  return {
    ...day, points: [points[0], points[points.length - 1]],
    full: { runs: day.totals ? [] : pack(full.runs) }, drawn: { runs: pack(drawn.runs), lifts: pack(drawn.lifts) },
  };
}

/** Only the points inside the frame { w, e, s, n }: what is outside is left out of the file, not just hidden (a watch
 *  left running on the drive home). A line that leaves and comes back becomes two. segments: any iterables of points. */
export function clipToFrame(segments, { w, e, s, n }) {
  const out = [];
  for (const seg of segments) {
    let cur = [];
    const flush = () => { if (cur.length >= 2) out.push(cur); cur = []; };
    for (const p of seg) if (p.lon >= w && p.lon <= e && p.lat >= s && p.lat <= n) cur.push(p); else flush();
    flush();
  }
  return out;
}

/** One day is drawn strongly; a season lets overlapping runs build the density instead of filling in. */
export const runOpacity = dayCount => Math.round(Math.max(0.3, 0.9 / Math.sqrt(dayCount)) * 100) / 100;

// minStep in map units, as pisteLineSets; tracks keep a little more shape
const PISTE_STEP = 1.5, TRACK_STEP = 1;
export const TRACK_PISTES = { name: 'pistes', stroke: '#C4C3BC', width: 1.2, opacity: 0.9, ink: true };
export const RIDE_LAYER = { name: 'rides', stroke: PALETTE.ink, width: 1.9, dash: '.1 5', opacity: 0.9 };
export const TRACK_RUN_WIDTH = 3.1;

/** pistes, lifts: parsePistes items; runs, rides: the days' runs and lifts, point lists. Same shape as pisteLineSets. */
export const trackLineSets = ({ pistes, lifts, runs, rides, dayCount }) => [
  { ...TRACK_PISTES, lines: pistes.map(p => p.points), minStep: PISTE_STEP },
  { ...LIFT_LAYER, lines: lifts.map(l => l.points), minStep: PISTE_STEP },
  { ...runLayer(TRACK_RUN_WIDTH, runOpacity(dayCount)), lines: runs, minStep: TRACK_STEP },
  { ...RIDE_LAYER, lines: rides, minStep: TRACK_STEP },
];

function measure(runs) {
  let distance = 0, descent = 0;
  for (const run of runs) {
    for (let k = 1; k < run.length; k++) distance += haversineM(run[k - 1], run[k]);
    descent += Math.max(0, run[0].alt - run[run.length - 1].alt);
  }
  return { distance, descent };
}

/** The numbers of the prepared days on a panel. panelCountOf(day): how many panels it is drawn on. A day on one panel
 *  counts the watch's totals, else its runs before trimming; a day on several gives each panel the runs drawn there,
 *  so no kilometre counts twice. A day may have totals alone (a Garmin CSV, at one resort). Only what is inside the frame is measured: the drive home is not skied. */
export function panelNumbers(days, panel, panelCountOf) {
  let distance = 0, descent = 0;
  for (const day of days) {
    // Zooming the view must not change totals or count travel outside the resort.
    const measured = part => measure(clipToFrame(part.runs, panel.box ?? panel.frame));
    const t = panelCountOf(day) > 1 ? measured(day.drawn) : day.totals ?? measured(day.full);
    distance += t.distance;
    descent += t.descent;
  }
  return { days: new Set(days.map(d => d.date)).size, km: distance / 1000, m: descent };
}

/** Written amounts: km to one decimal below 100, metres to the nearest 100, thousands with a thin space. */
export function amounts({ km, m }) {
  const grouped = n => n.toLocaleString('en-US').replace(/,/g, '\u2009');
  return { km: grouped(km < 100 ? Math.round(km * 10) / 10 : Math.round(km)), m: grouped(Math.round(m / 100) * 100) };
}

/** "4 DAYS · 86 KM · 14 200 M" */
export function numbersLine({ days, ...rest }) {
  const { km, m } = amounts(rest);
  return `${days} ${days === 1 ? 'DAY' : 'DAYS'} · ${km} KM · ${m} M`;
}
