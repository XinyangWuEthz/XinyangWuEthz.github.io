// Piste, lift and peak data from Overpass JSON, as line sets for renderMap.
import { latinName } from './names.mjs';
import { PISTE_COLOURS } from './style.mjs';
import { LIFT_LAYER } from './lines.mjs';

export function pisteQuery({ w, e, s, n }) {
  const bbox = `(${s},${w},${n},${e})`;
  return `[out:json][timeout:25];(way["piste:type"="downhill"]${bbox};`
    + `way["aerialway"]["aerialway"!~"^(pylon|station|goods)$"]${bbox};`
    + `node["natural"="peak"]["name"]["ele"]${bbox};);out geom;`;
}

const DIFFICULTY = { novice: 'easy', easy: 'easy', intermediate: 'intermediate', advanced: 'advanced',
  expert: 'advanced', extreme: 'advanced', freeride: 'freeride' };

export function parsePistes(json) {
  const pistes = [], lifts = [], peaks = [];
  for (const el of json?.elements ?? []) {
    const t = el.tags ?? {};
    if (el.type === 'way' && Array.isArray(el.geometry) && el.geometry.length > 1) {
      const points = el.geometry.map(g => ({ lon: g.lon, lat: g.lat }));
      if (t['piste:type'] === 'downhill') {
        const v = String(t['piste:difficulty'] ?? '').trim().toLowerCase();
        pistes.push({ difficulty: Object.hasOwn(DIFFICULTY, v) ? DIFFICULTY[v] : 'unknown', points });
      }
      else if (t.aerialway && !/^(pylon|station|goods)$/.test(t.aerialway)) lifts.push({ points });
    } else if (el.type === 'node' && t.natural === 'peak') {
      // A name with no Latin part (ニセコアンヌプリ) falls back to name:en.
      const name = latinName(t.name) ?? latinName(t['name:en']), alt = Math.round(parseFloat(t.ele));
      const prominence = Number.parseFloat(t.prominence);
      if (name && Number.isFinite(alt)) {
        peaks.push({ name, alt, lon: el.lon, lat: el.lat, prominence: Number.isFinite(prominence) ? prominence : null, wikidata: Boolean(t.wikidata) });
      }
    }
  }
  return { pistes, lifts, peaks };
}

// minStep 1.5 map units (~40 m at 28 m/unit): drops points closer than that, keeps piste shape.
const MIN_STEP = 1.5;
const SETS = [
  { key: 'unknown', width: '1.1', opacity: '.8', includes: ['unknown', 'freeride'] },
  { key: 'easy', width: '1.8', opacity: '.9' },
  { key: 'intermediate', width: '1.8', opacity: '.9' },
  { key: 'advanced', width: '1.8', opacity: '.9' },
];

export function pisteLineSets({ pistes, lifts }) {
  const sets = SETS.map(({ key, width, opacity, includes = [key] }) => ({
    name: `piste-${key}`, lines: pistes.filter(p => includes.includes(p.difficulty)).map(p => p.points),
    minStep: MIN_STEP, stroke: PISTE_COLOURS[key === 'unknown' ? 'unknown' : key], width, opacity, ink: true,
  }));
  return [...sets, { ...LIFT_LAYER, lines: lifts.map(l => l.points), minStep: MIN_STEP }];
}
