// Dev check for compose: a three-map poster from cached terrain tiles, the committed OSM peak caches and the
// small Overpass fixture (pistes and a lift near Zermatt). No network. Writes tmp/poster-sample.svg and
// tmp/poster-sample-maps.svg.
//   node scripts/ski/poster-sample.mjs [--tiles DIR]
import fs from 'node:fs';
import { renderMap } from '../../src/lib/atlas/render.mjs';
import { parsePistes, pisteLineSets } from '../../src/lib/atlas/pistes.mjs';
import { pickPeaks } from '../../src/lib/atlas/labels.mjs';
import { posterStats, panelScale } from '../../src/lib/atlas/poster.mjs';
import { layoutPoster, layoutMaps } from '../../src/lib/atlas/layout.mjs';
import { composePoster, composeMaps } from '../../src/lib/atlas/compose.mjs';
import { PANEL_FADE, OVERVIEW_FADE } from '../../src/lib/atlas/style.mjs';
import { diskTiles, pngDataUrl } from './tiles.mjs';
import { posterFonts } from './fonts.mjs';
import { regions } from './config.mjs';

const arg = (name, fallback) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : fallback; };
const TILES = arg('--tiles', 'data-raw/ski/tiles');
const read = f => JSON.parse(fs.readFileSync(new URL(f, import.meta.url), 'utf8'));
const index = read('../../public/ski/make/resorts.json').resorts;
const entry = id => index.find(e => e.id === id);
const fixture = parsePistes(read('test/fixtures/overpass-small.json'));
// Peak caches store their area padded by 0.03° (peaks.mjs); the panel frame is the area without it.
const cacheFrame = b => ({ w: b.w + 0.03, e: b.e - 0.03, s: b.s + 0.03, n: b.n - 0.03 });
const cache = id => read(`osm-peaks/${id}.json`);

const configResorts = regions.flatMap(r => r.resorts);
const configPeaks = regions.flatMap(r => (Array.isArray(r.peaks) ? r.peaks : []));
const SAMPLE = [
  { numeral: 'I', entries: ['fc76f378a2'], frame: { w: 7.66, e: 7.82, s: 45.96, n: 46.07 },
    peaks: [...configPeaks, ...fixture.peaks] },
  { numeral: 'II', entries: ['7fda1758b5', '170c8c0d27'], frame: cacheFrame(cache('anniviers-1').bbox), peaks: cache('anniviers-1').peaks },
  { numeral: 'III', entries: ['68b126bc31'], frame: cacheFrame(cache('trois-vallees-1').bbox), peaks: cache('trois-vallees-1').peaks },
];
const inside = (f, p) => p.lon >= f.w && p.lon <= f.e && p.lat >= f.s && p.lat <= f.n;

const panels = [];
for (const s of SAMPLE) {
  const { mPerUnit, zoom, step } = panelScale(s.frame);
  const map = await renderMap({
    frame: s.frame, mPerUnit, zoom, getTile: diskTiles(TILES, zoom), encodePng: pngDataUrl,
    terrain: { step, phoneStep: 200, fade: PANEL_FADE }, lineSets: pisteLineSets(fixture),
  });
  const xy = p => { const [x, y] = map.proj.toXY(p.lon, p.lat); return { x, y }; };
  const entries = s.entries.map(entry);
  const peaks = pickPeaks(s.peaks.filter(p => inside(s.frame, p)).map(p => ({ name: p.name, alt: p.alt, ...xy(p) })),
    { w: map.w, h: map.h }, { max: 4, inset: 30 });
  panels.push({
    numeral: s.numeral, name: entries.map(e => e.name).join(' · '), country: entries[0].country,
    terrainSvg: map.terrainSvg, linesSvg: map.linesSvg, w: map.w, h: map.h, mPerUnit,
    marks: [
      ...configResorts.filter(r => inside(s.frame, r)).map(r => ({ kind: 'resort', name: r.name, ...xy(r) })),
      ...peaks.map(p => ({ kind: 'peak', name: p.name, alt: p.alt, x: p.x, y: p.y })),
    ],
    entries, centre: { lon: (s.frame.w + s.frame.e) / 2, lat: (s.frame.s + s.frame.n) / 2 },
  });
}

// Terrain overview around all three frames, from the z8 tiles the Atlas overview cached.
const all = SAMPLE.map(s => s.frame);
const ovFrame = { w: Math.min(...all.map(f => f.w)) - 0.35, e: Math.max(...all.map(f => f.e)) + 0.35,
  s: Math.min(...all.map(f => f.s)) - 0.2, n: Math.max(...all.map(f => f.n)) + 0.2 };
const ov = await renderMap({
  frame: ovFrame, mPerUnit: 250, refLat: (ovFrame.s + ovFrame.n) / 2, zoom: 8, getTile: diskTiles(TILES, 8), encodePng: pngDataUrl,
  terrain: { step: 250, phoneStep: 1000, exaggerate: 6, shadeOpacity: 0.1, fade: OVERVIEW_FADE },
});
const overview = {
  mode: 'terrain', terrainSvg: ov.terrainSvg, w: ov.w, h: ov.h,
  dots: panels.map(p => { const [x, y] = ov.proj.toXY(p.centre.lon, p.centre.lat); return { x, y, numeral: p.numeral }; }),
};

const fonts = posterFonts();
const boxes = panels.map(p => ({ w: p.w, h: p.h }));
const poster = composePoster({
  layout: layoutPoster({ panels: boxes, overview }), title: panels.map(p => p.name).join(' · '),
  stats: posterStats(panels.flatMap(p => p.entries)), overview, panels, fonts,
});
const maps = composeMaps({ layout: layoutMaps({ panels: boxes, overview }), overview, panels, fonts });
fs.mkdirSync('tmp', { recursive: true });
fs.writeFileSync('tmp/poster-sample.svg', poster);
fs.writeFileSync('tmp/poster-sample-maps.svg', maps);
console.log(`tmp/poster-sample.svg ${(poster.length / 1024).toFixed(0)} KB, tmp/poster-sample-maps.svg ${(maps.length / 1024).toFixed(0)} KB`);
