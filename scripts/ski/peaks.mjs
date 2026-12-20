// Named OSM peaks for a panel, cached with the area they cover (committed under scripts/ski/osm-peaks
// so re-runs need no network). Label placement lives in src/lib/atlas/labels.mjs.
import fs from 'node:fs';
import { overpass as libOverpass } from '../../src/lib/atlas/overpass.mjs';

/** True when a cache file was fetched for an area containing the whole frame. */
export function cacheCovers(cache, frame) {
  const b = cache && !Array.isArray(cache) && cache.bbox;
  return Boolean(b) && b.w <= frame.w && b.e >= frame.e && b.s <= frame.s && b.n >= frame.n;
}

export async function fetchOsmPeaks(bbox, cacheFile) {
  if (fs.existsSync(cacheFile)) {
    const cache = JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
    if (cacheCovers(cache, bbox)) return cache.peaks;
  }
  const m = 0.03; // ~3 km
  const fetchBox = { w: bbox.w - m, e: bbox.e + m, s: bbox.s - m, n: bbox.n + m };
  const q = `[out:json][timeout:25];node["natural"="peak"]["name"]["ele"](${fetchBox.s},${fetchBox.w},${fetchBox.n},${fetchBox.e});out;`;
  const res = await overpass(q);
  const peaks = res.elements
    .map(e => ({ name: e.tags.name, alt: Math.round(parseFloat(e.tags.ele)), lat: e.lat, lon: e.lon }))
    .filter(p => Number.isFinite(p.alt));
  // store a slightly larger area than asked, so small frame changes on later runs reuse it
  fs.writeFileSync(cacheFile, JSON.stringify({ bbox: fetchBox, peaks }));
  return peaks;
}

export const overpass = q => libOverpass(q, {
  headers: { 'User-Agent': 'ski-atlas-build/1.0', Accept: 'application/json' },
  sleep: ms => new Promise(r => setTimeout(r, ms)),
});
