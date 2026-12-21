// Which resort a ski day belongs to, and which resorts the days put on the poster.
//
// The index is full of nested and padded boxes (Val Gardena inside Dolomiti Superski, Parsenn beside Jakobshorn), so
// a point is often in several. The resort skied is the one nearest the middle of the day; a large area is held
// back a little, so an umbrella does not win by a hair. Checked on 29 known spots.

const HOLDS = 0.8;            // a box with this share of the points holds the day
const ADDS = 0.1;             // when no box holds it, each resort must add at least this share
const MAX_RESORTS = 3;        // and a day is spread over no more than this many
const AREA_WEIGHT = 0.04;     // km of distance per km of box side

const KM_PER_DEG = 111.32;
const kmPerDegLon = lat => KM_PER_DEG * Math.cos(lat * Math.PI / 180);

function median(values) {
  const v = Float64Array.from(values).sort(), m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

const inBox = ([w, s, e, n], p) => p.lon >= w && p.lon <= e && p.lat >= s && p.lat <= n;

// km from the day's middle to the resort, plus AREA_WEIGHT × √(box km²); lower is better
function scoreOf(resort, mid) {
  const [w, s, e, n] = resort.box, k = kmPerDegLon(mid.lat);
  const km = Math.hypot((resort.at[0] - mid.lon) * k, (resort.at[1] - mid.lat) * KM_PER_DEG);
  const area = (e - w) * kmPerDegLon((s + n) / 2) * (n - s) * KM_PER_DEG;
  return km + AREA_WEIGHT * Math.sqrt(area);
}

/** points: the day's trimmed points. → ids: the resorts it was skied at (usually one); options: every resort whose box
 *  holds the day, best first, so the visitor can choose another. Both empty when no box matches. */
export function matchDay(points, resorts) {
  if (!points.length) return { ids: [], options: [] };
  const day = { w: Infinity, s: Infinity, e: -Infinity, n: -Infinity };
  for (const p of points) {
    day.w = Math.min(day.w, p.lon); day.e = Math.max(day.e, p.lon);
    day.s = Math.min(day.s, p.lat); day.n = Math.max(day.n, p.lat);
  }
  const mid = { lon: median(points.map(p => p.lon)), lat: median(points.map(p => p.lat)) };
  const near = resorts.filter(({ box: [w, s, e, n] }) => w <= day.e && e >= day.w && s <= day.n && n >= day.s)
    .map(r => ({ id: r.id, box: r.box, score: scoreOf(r, mid) })).sort((a, b) => a.score - b.score);
  const count = (r, pts) => pts.reduce((k, p) => k + inBox(r.box, p), 0);

  const options = near.filter(r => count(r, points) >= HOLDS * points.length).map(r => r.id);
  if (options.length) return { ids: [options[0]], options };

  // No box holds the day: take the box with the most points not yet covered (among those within 10 % of it, the best
  // score) until the day is covered. A drive past other areas adds too few points to any of them.
  const ids = [];
  let rest = points;
  while (ids.length < MAX_RESORTS && points.length - rest.length < HOLDS * points.length) {
    const counts = near.map(r => count(r, rest)), most = Math.max(0, ...counts);
    if (!most || most < ADDS * points.length) break;
    const best = near[counts.findIndex(c => c >= 0.9 * most)];   // near is in score order
    ids.push(best.id);
    rest = rest.filter(p => !inBox(best.box, p));
  }
  return { ids, options: [] };
}

/** The resorts the days add beside the picks made by hand. days: { date, resorts: id[] }[]. The free places go to the
 *  resorts with the most distinct dates (ties: the earlier first date). add: in order of first date; left: the
 *  resorts there was no place for. Manual and dismissed resorts are in neither. */
export function autoPicks({ days, manualIds, dismissedIds, max }) {
  const skip = new Set([...manualIds, ...dismissedIds]), dates = new Map();
  for (const day of days) for (const id of day.resorts) {
    if (skip.has(id)) continue;
    if (!dates.has(id)) dates.set(id, new Set());
    dates.get(id).add(day.date);
  }
  const all = [...dates].map(([id, set]) => ({ id, n: set.size, first: [...set].sort()[0] }));
  const byFirst = (a, b) => (a.first < b.first ? -1 : a.first > b.first ? 1 : 0);
  const ranked = [...all].sort((a, b) => b.n - a.n || byFirst(a, b));
  const free = Math.max(0, max - [...manualIds].length);
  const ids = list => list.sort(byFirst).map(r => r.id);
  return { add: ids(ranked.slice(0, free)), left: ids(ranked.slice(free)) };
}
