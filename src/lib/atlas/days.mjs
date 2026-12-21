// Ski days from a recording's content: GPX text, or FIT data as fit-file-parser returns it, and the numbers of a day
// from a Garmin CSV. Nothing here reads files.
// A day is { date, points: [{ lon, lat, alt, t }], totals: { distance, descent } | null }, t in seconds, metres.
import { splitRunsLifts, countRuns } from './segments.mjs';

export const SKI_SPORTS = ['alpine_skiing', 'snowboarding'];
export const REASONS = {
  unreadable: 'could not read', notSki: 'not a ski day', noResort: 'no resort found', duplicate: 'already added',
  folder: 'could not read the whole folder', notGarmin: 'not a Garmin ski activity',
};
const none = reason => ({ days: [], reason });

// A point without an altitude takes the one before it (the first ones the first known), so a gap never looks like
// a lift or a fall.
function fillAltitudes(points) {
  let last = points.find(p => Number.isFinite(p.alt))?.alt ?? 0;
  for (const p of points) { if (Number.isFinite(p.alt)) last = p.alt; else p.alt = last; }
  return points;
}

// ---- FIT -------------------------------------------------------------------------------------------------
// A recording can start with an empty session. The watch's ski distance
// covers the runs before any trimming or simplification for the maps.
export function skiTotals(sessions = [], sports = ['alpine_skiing']) {
  let distance = 0, descent = 0;
  for (const session of sessions) {
    if (session.sport && !sports.includes(session.sport)) continue;
    distance += session.total_distance ?? 0;
    descent += session.total_descent ?? 0;
  }
  return { distance, descent };
}

export function pointsFromFit(data) {
  return fillAltitudes((data.records || [])
    .filter(r => r.position_lat != null && r.position_long != null)
    .map(r => ({
      lon: r.position_long, lat: r.position_lat,
      alt: r.enhanced_altitude ?? r.altitude,
      t: Math.round(new Date(r.timestamp).getTime() / 1000),
    })));
}

// ---- days ------------------------------------------------------------------------------------------------
/** The date where the day was skied, from the longitude alone (one hour per 15°): good enough to count days. */
export const localDate = (t, lon) => new Date((t + Math.round(lon / 15) * 3600) * 1000).toISOString().slice(0, 10);

/** Northern ski seasons run from July through June in the Atlas. */
export function seasonOf(date) {
  const [y, m] = date.split('-').map(Number);
  const start = m >= 7 ? y : y - 1;
  return `${start}/${String(start + 1).slice(2)}`;
}

/** At least one lift and one real run: what a hike, a drive or a flat ski tour does not have. */
function skied(points) {
  const { runs, lifts } = splitRunsLifts(points);
  return lifts.length > 0 && countRuns(runs) >= 1;
}

const usable = points => points.filter(p => Number.isFinite(p.t) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180)
  .sort((a, b) => a.t - b.t);

/** Parsed FIT data → one day. totals only when the watch gave both numbers; otherwise the runs are measured. */
export function daysFromFit(data) {
  const points = usable(pointsFromFit(data)), sessions = data.sessions ?? [];
  const sports = sessions.map(s => s.sport).filter(Boolean);
  // the sport comes first: a run on a treadmill has no positions, but it was read
  if (sports.length && !sports.some(s => SKI_SPORTS.includes(s))) return none(REASONS.notSki);
  if (!points.length) return none(REASONS.unreadable);
  if (!sports.length && !skied(points)) return none(REASONS.notSki);
  const totals = skiTotals(sessions, SKI_SPORTS);
  return {
    days: [{
      date: localDate(points[0].t, points[0].lon), points,
      totals: sports.length && totals.distance > 0 && totals.descent > 0 ? totals : null,
    }],
    reason: null,
  };
}

// ---- GPX -------------------------------------------------------------------------------------------------
// Regular expressions, not DOMParser: the library runs in Node too. A tag may carry a namespace prefix.
const NS = '(?:[\\w.-]+:)?';
const TRKPT = new RegExp(`<${NS}trkpt\\b([^>]*?)(?:/>|>([\\s\\S]*?)</${NS}trkpt\\s*>)`, 'g');
const TRK = new RegExp(`(?=<${NS}trk\\b)`);
// parts of a track that may hold a <type> of their own
const INNER = new RegExp(`<(${NS}(?:link|extensions|trkseg))\\b[^>]*?(?:/>|>[\\s\\S]*?</\\1\\s*>)`, 'g');
const tag = name => new RegExp(`<${NS}${name}\\b[^>]*>\\s*([^<]*?)\\s*<`);
const ELE = tag('ele'), TIME = tag('time'), TYPE = tag('type');
const attr = name => new RegExp(`(?:^|\\s)${name}\\s*=\\s*["']([^"']*)["']`);
const LAT = attr('lat'), LON = attr('lon');
const number = s => (s?.trim() ? Number(s) : NaN);
// GPX times are UTC; one written without a zone would be read as the visitor's own.
const seconds = s => (s ? Math.round(Date.parse(/(?:Z|[+-]\d\d:?\d\d)$/i.test(s) ? s : `${s}Z`) / 1000) : NaN);

const trackPoints = track => usable([...track.matchAll(TRKPT)].map(([, attrs, body = '']) => ({
  lon: number(LON.exec(attrs)?.[1]), lat: number(LAT.exec(attrs)?.[1]),
  alt: number(ELE.exec(body)?.[1]), t: seconds(TIME.exec(body)?.[1]),
})));

/** False when the track's own <type> names another sport. */
function maySki(track) {
  const type = TYPE.exec(track.replace(INNER, ''))?.[1] ?? '';   // Strava once wrote numbers here
  return !type || Number.isFinite(Number(type)) || /ski|snowboard/i.test(type);
}

/** GPX text → a day per local date, from its tracks whose <type>, when it names a sport, is skiing or snowboarding.
 *  A ski day holds a lift and a run. */
export function daysFromGpx(text) {
  const parts = text.split(TRK);   // the first is what comes before any track
  const tracks = parts.map(track => ({ track, points: trackPoints(track) })).filter(t => t.points.length);
  if (!tracks.length) return none(parts.slice(1).some(t => !maySki(t)) ? REASONS.notSki : REASONS.unreadable);
  const points = usable(tracks.filter(t => maySki(t.track)).flatMap(t => t.points));
  const byDate = new Map();
  for (const p of fillAltitudes(points)) {
    const date = localDate(p.t, p.lon);
    if (!byDate.has(date)) byDate.set(date, []);
    byDate.get(date).push(p);
  }
  const days = [...byDate].filter(([, pts]) => skied(pts)).map(([date, pts]) => ({ date, points: pts, totals: null }));
  return days.length ? { days, reason: null } : none(REASONS.notSki);
}

// ---- a Garmin CSV ------------------------------------------------------------------------------------------
// What Garmin Connect exports for one ski activity: a row per run, then the summary. It has no positions and no date,
// only the numbers. The header's language varies and is not read: the runs must add up to the summary instead.
const DISTANCE = 3, DESCENT = 4;   // columns
const cellsOf = line => [...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map(([, quoted, bare]) => (quoted ?? bare).replace(/""/g, '"').trim());

// 1,102.5 or 1.102,5; what does not fit the reading is no number
const readings = [[/^(\d+|\d{1,3}([,’'\s]\d{3})+)(\.\d+)?$/, /[,’'\s]/g], [/^(\d+|\d{1,3}([.’'\s]\d{3})+)(,\d+)?$/, /[.’'\s]/g]]
  .map(([shape, grouping]) => cell => (shape.test(cell) ? Number(cell.replace(grouping, '').replace(',', '.')) : NaN));

/** The summary's number in a column, or NaN when the runs do not add up to it (within 1 % and their rounding). */
function checkedTotal(rows, column, read, unit) {
  const value = row => (/^-*$/.test(row[column] ?? '') ? 0 : read(row[column]));
  const runs = rows.slice(0, -1), total = value(rows[rows.length - 1]);
  const off = Math.abs(runs.reduce((sum, row) => sum + value(row), 0) - total);
  return off <= 0.01 * total + 0.5 * unit * runs.length ? total : NaN;
}

/** CSV text → { distance, descent } in metres, or null when it is not a Garmin ski activity. */
export function totalsFromCsv(text) {
  const rows = text.replace(/^\ufeff/, '').split(/\r?\n/).filter(line => line.trim()).slice(1).map(cellsOf);
  if (rows.length < 2) return null;
  for (const read of readings) {
    const distance = checkedTotal(rows, DISTANCE, read, 0.01), descent = checkedTotal(rows, DESCENT, read, 1);
    // The units are not named, but skiing drops 50 to 400 m per km, which is over 400 ft per mile. A speed or a
    // misread decimal in either column falls outside both.
    const steepness = descent / distance;
    if (steepness >= 50 && steepness <= 400) return { distance: distance * 1000, descent };
    if (steepness > 400 && steepness <= 2600) return { distance: distance * 1609.344, descent: descent * 0.3048 };
  }
  return null;
}

// ---- the same day again ------------------------------------------------------------------------------------
/** Its time overlaps a day already read by more than half of the shorter one: the file again, or its GPX or FIT twin. */
export function isDuplicate(day, days) {
  const span = d => [d.points[0].t, d.points[d.points.length - 1].t];
  const [a0, a1] = span(day);
  return days.some(d => {
    const [b0, b1] = span(d);
    return Math.min(a1, b1) - Math.max(a0, b0) > 0.5 * Math.min(a1 - a0, b1 - b0);
  });
}
