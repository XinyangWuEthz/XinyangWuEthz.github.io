// Peak labels: fetch named OSM peaks for a panel (cached), keep a few high, well-spaced ones.
import fs from 'node:fs';
import { M_PER_UNIT } from './config.mjs';

export function pickPeaks(candidates, frame, { max = 4, inset = 60, minSpacing = 3000 / M_PER_UNIT } = {}) {
  const inside = candidates.filter(p => p.x >= inset && p.x <= frame.w - inset && p.y >= inset && p.y <= frame.h - inset);
  const kept = [];
  for (const p of [...inside].sort((a, b) => b.alt - a.alt)) {
    if (kept.length >= max) break;
    if (kept.every(q => Math.hypot(p.x - q.x, p.y - q.y) >= minSpacing)) kept.push(p);
  }
  return kept;
}

export async function fetchOsmPeaks(bbox, cacheFile) {
  if (fs.existsSync(cacheFile)) return JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
  const q = `[out:json][timeout:25];node["natural"="peak"]["name"]["ele"](${bbox.s},${bbox.w},${bbox.n},${bbox.e});out;`;
  const res = await overpass(q);
  const peaks = res.elements
    .map(e => ({ name: e.tags.name, alt: Math.round(parseFloat(e.tags.ele)), lat: e.lat, lon: e.lon }))
    .filter(p => Number.isFinite(p.alt));
  fs.writeFileSync(cacheFile, JSON.stringify(peaks));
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
