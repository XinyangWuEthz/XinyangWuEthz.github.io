// Peak labels: fetch named OSM peaks for a panel (cached with the area it covers, committed under
// scripts/ski/osm-peaks so re-runs need no network), keep a few high, well-spaced, placeable ones.
import fs from 'node:fs';
import { M_PER_UNIT } from './config.mjs';

// Rough phone label box in map units: 12 px Plex at ~0.56 em per character, 9 px symbol, 4 px gap,
// as RegionMap draws it. side: 'r' label right of the symbol, 'l' left of it, 'b' centred below,
// 'br' / 'bl' below and running right / left from the symbol.
const CHAR_PX = 12 * 0.56;
export function labelBox(mark, pxPerUnit, side) {
  const u = px => px / pxPerUnit;
  const textPx = mark.name.length * CHAR_PX;
  if (side[0] === 'b') {
    // below the symbol: centred ('b'), starting at it ('br') or ending at it ('bl')
    const x0 = side === 'b' ? mark.x - u(textPx / 2) : side === 'br' ? mark.x - u(5) : mark.x + u(5) - u(textPx);
    const y0 = mark.y - u(4);
    return { x0, x1: x0 + u(textPx), y0, y1: y0 + u(9 + 3 + 14) };
  }
  const wPx = 13 + textPx, pad = u(5);
  const x0 = side === 'l' ? mark.x + pad - u(wPx) : mark.x - pad;
  return { x0, x1: x0 + u(wPx), y0: mark.y - u(7), y1: mark.y + u(7) };
}

/** First side whose label box stays inside the panel, or null when none does. */
export function labelSide(mark, frame, pxPerUnit) {
  for (const side of ['r', 'l', 'b', 'br', 'bl']) {
    const b = labelBox(mark, pxPerUnit, side);
    if (b.x0 >= 0 && b.x1 <= frame.w && b.y0 >= 0 && b.y1 <= frame.h) return side;
  }
  return null;
}

const hits = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

export function pickPeaks(candidates, frame, { max = 4, inset = 60, minSpacing = 3000 / M_PER_UNIT, avoid = [], avoidBoxes = [], pxPerUnit } = {}) {
  const taken = pxPerUnit ? [...avoidBoxes, ...avoid.map(m => labelBox(m, pxPerUnit, m.side ?? labelSide(m, frame, pxPerUnit) ?? 'b'))] : [];
  const inside = candidates.filter(p => p.x >= inset && p.x <= frame.w - inset && p.y >= inset && p.y <= frame.h - inset);
  const kept = [];
  for (const p of [...inside].sort((a, b) => b.alt - a.alt)) {
    if (kept.length >= max) break;
    if (!kept.every(q => Math.hypot(p.x - q.x, p.y - q.y) >= minSpacing)) continue;
    if (!pxPerUnit) { kept.push(p); continue; }
    const side = labelSide(p, frame, pxPerUnit);
    if (!side) continue;
    const b = labelBox(p, pxPerUnit, side);
    if (taken.some(t => hits(b, t))) continue;
    taken.push(b);
    kept.push({ ...p, side });
  }
  return kept;
}

/** Always-on labels for a set of dots: each takes the first side that fits in the frame and covers
 * no other dot and no earlier label; marks with no such side get side null (shown on hover only). */
export function placeLabels(marks, frame, pxPerUnit, dotPx = 4) {
  const d = dotPx / pxPerUnit;
  const dots = marks.map(m => ({ x0: m.x - d, x1: m.x + d, y0: m.y - d, y1: m.y + d }));
  const taken = [];
  return marks.map((m, k) => {
    for (const side of ['r', 'l', 'b', 'br', 'bl']) {
      const b = labelBox(m, pxPerUnit, side);
      if (b.x0 < 0 || b.y0 < 0 || b.x1 > frame.w || b.y1 > frame.h) continue;
      if (taken.some(t => hits(b, t)) || dots.some((t, j) => j !== k && hits(b, t))) continue;
      taken.push(b);
      return { ...m, side };
    }
    return { ...m, side: null };
  });
}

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

const MIRRORS = ['https://overpass-api.de/api/interpreter'];
async function overpass(q) {
  let last;
  for (let attempt = 0; attempt < 3; attempt++) {
    const url = MIRRORS[attempt % MIRRORS.length];
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'User-Agent': 'ski-atlas-build/1.0', Accept: 'application/json' },
        body: new URLSearchParams({ data: q }),
      });
      const text = await res.text();
      if (res.ok) {
        try { return JSON.parse(text); } catch { /* an HTML/XML error page: retry */ }
      }
      last = new Error(`Overpass ${url}: HTTP ${res.status} ${text.slice(0, 160).replace(/\s+/g, ' ')}`);
      console.warn(String(last));
    } catch (e) { last = e; }
    await new Promise(r => setTimeout(r, 2000 * (attempt + 1)));
  }
  throw last;
}
