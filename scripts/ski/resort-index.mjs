import { latinName } from '../../src/lib/atlas/names.mjs';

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

export function indexEntry(feature) {
  const p = feature.properties;
  const en = p.places?.[0]?.localized?.en ?? {};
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
