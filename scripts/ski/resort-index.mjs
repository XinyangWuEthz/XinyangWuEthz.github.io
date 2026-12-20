import { latinName } from '../../src/lib/atlas/names.mjs';
import { fold } from '../../src/lib/atlas/search.mjs';

const M_LAT = 111320; // metres per degree of latitude
const r3 = v => Math.round(v * 1000) / 1000;
const r1 = v => Math.round(v * 10) / 10;
// Every OpenSkiMap difficulty, so a resort graded only 'other' or 'extreme' still counts its pistes.
const DIFFICULTIES = ['novice', 'easy', 'intermediate', 'advanced', 'expert', 'extreme', 'freeride', 'other'];

const outerRings = g => g.type === 'Polygon' ? [g.coordinates[0]]
  : g.type === 'MultiPolygon' ? g.coordinates.map(p => p[0]) : [];

const ringVertices = ring => {
  const last = ring.length - 1;
  const closed = last > 0 && ring[0][0] === ring[last][0] && ring[0][1] === ring[last][1];
  return closed ? ring.slice(0, -1) : ring;
};

export function queryBox(feature, { padM = 2000, capKm = 40 } = {}) {
  const g = feature.geometry;
  let cx, cy, hw, hh; // centre (deg), half extents (m)
  if (g.type === 'Point') {
    const hint = feature.properties?.viewportHint;
    const half = hint ? Math.hypot(hint.rotatedWidthMeters, hint.rotatedHeightMeters) / 2 : 5000;
    [cx, cy] = hint?.center ?? g.coordinates;
    hw = hh = half;
  } else {
    const pts = outerRings(g).flat();
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    const [w, e, s, n] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    cx = (w + e) / 2; cy = (s + n) / 2;
    const mLon = M_LAT * Math.cos(cy * Math.PI / 180);
    hw = (e - w) / 2 * mLon;
    hh = (n - s) / 2 * M_LAT;
  }
  const mLon = M_LAT * Math.cos(cy * Math.PI / 180);
  const cap = capKm * 500;
  hw = Math.min(hw + padM, cap);
  hh = Math.min(hh + padM, cap);
  return { w: cx - hw / mLon, e: cx + hw / mLon, s: cy - hh / M_LAT, n: cy + hh / M_LAT };
}

function dot(g) {
  if (g.type === 'Point') return g.coordinates;
  const v = outerRings(g).flatMap(ringVertices);
  return [v.reduce((a, p) => a + p[0], 0) / v.length, v.reduce((a, p) => a + p[1], 0) / v.length];
}

// Words that say nothing about which village an area belongs to: ski words, articles, and the generic parts of
// place names (San Martino and San Vigilio do not make "San Ćiascian" the village of the Dolomiti Superski).
const NOISE = new Set(['ski', 'skiing', 'area', 'resort', 'skigebiet', 'station', 'lift', 'lifts', 'arena',
  'the', 'and', 'les', 'del', 'der', 'die', 'bei',
  'saint', 'sainte', 'sankt', 'san', 'santa', 'santo', 'mont', 'monte', 'mount', 'mountain', 'hill', 'val', 'valle', 'lac', 'lake', 'see', 'bad', 'puy']);
const keyWords = s => fold(s).split(/[^\p{L}\p{N}]+/u).filter(w => w.length >= 3 && !NOISE.has(w));

// The place an area is labelled with. OpenSkiMap lists every place an area touches, sorted by locality name, so the
// first is often a neighbour or a stray geocode (St. Anton's first is "Grechanaya Balka"). Prefer the locality that
// shares a word with the area's name (St Anton am Arlberg), then the one other localities are named after
// (Kitzbuhel, for Reith bei Kitzbühel; Davos Dorf, for Davos Platz), then OpenSkiMap's order.
export function labelPlace(name, places = []) {
  const ens = places.map(pl => pl?.localized?.en).filter(Boolean);
  const named = ens.filter((en, i) => en.locality && ens.findIndex(o => o.locality === en.locality) === i);
  if (!named.length) return { place: ens[0] ?? {}, near: [] };
  const nameWords = new Set(keyWords(name));
  const score = en => {
    const ws = keyWords(en.locality);
    const shared = ws.filter(w => nameWords.has(w)).length;
    const echoed = ws.length ? named.filter(o => o !== en && keyWords(o.locality).includes(ws[0])).length : 0;
    return shared * 100 + echoed;
  };
  let best = named[0];
  for (const en of named) if (score(en) > score(best)) best = en;
  return { place: best, near: named.filter(en => en !== best).map(en => en.locality) };
}

export function indexEntry(feature) {
  const p = feature.properties;
  const { place: en, near } = labelPlace(p.name, p.places);
  const b = queryBox(feature);
  const byDiff = p.statistics?.runs?.byActivity?.downhill?.byDifficulty ?? {};
  const km = {};
  for (const d of DIFFICULTIES) {
    const len = byDiff[d]?.lengthInKm;
    if (len > 0) km[d] = r1(len);
  }
  const elev = [p.statistics?.maxElevation, p.statistics?.lifts?.maxElevation].filter(Number.isFinite);
  const [lon, lat] = dot(feature.geometry);
  return {
    id: p.id.slice(0, 10),
    name: latinName(p.name),
    ...(en.locality ? { locality: en.locality } : {}),
    ...(near.length ? { near } : {}),
    ...(en.region ? { region: en.region } : {}),
    country: en.country ?? null,
    at: [r3(lon), r3(lat)],
    box: [r3(b.w), r3(b.s), r3(b.e), r3(b.n)],
    conv: p.runConvention ?? null,
    km,
    top: elev.length ? Math.round(Math.max(...elev)) : null,
  };
}

export function buildIndex(fc, downloaded) {
  const resorts = fc.features
    .filter(f => {
      const p = f.properties;
      return p.activities?.includes('downhill') && p.status === 'operating'
        && p.statistics?.runs?.byActivity?.downhill && latinName(p.name);
    })
    .map(indexEntry)
    .sort((a, b) => a.name.localeCompare(b.name));
  const seen = new Set();
  for (const r of resorts) {
    if (seen.has(r.id)) throw new Error(`short id collision: ${r.id} (${r.name})`);
    seen.add(r.id);
  }
  return { source: 'OpenSkiMap', downloaded, resorts };
}
