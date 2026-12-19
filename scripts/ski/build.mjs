// Ski Atlas pipeline: local FIT files + terrain tiles -> src/data/ski/atlas.json and
// public/ski/<panel>.terrain.svg. Run by hand when new ski days are added:
//   node scripts/ski/build.mjs [--fit DIR] [--tiles DIR] [--check]
import fs from 'node:fs';
import path from 'node:path';
import { regions as REGIONS, OVERVIEW_M_PER_UNIT, OVERVIEW_CONTOUR_STEP, OVERVIEW_CITIES, LOCATOR } from './config.mjs';
import { readActivity } from './fit.mjs';
import { assignResort } from './assign.mjs';
import { splitRunsLifts, countRuns, trimEnds } from './segments.mjs';
import { localDate, summarise, toRoman } from './stats.mjs';
import { framePanels } from './panels.mjs';
import { makeProjection } from './project.mjs';
import { toPathD, tracksSvg } from './paths.mjs';
import { ensureTiles, elevationGrid, contourPaths, hillshadePng, terrainSvg, sampleGrid, landPath } from './terrain.mjs';
import { overviewFrame, placeNumerals, numeralBox } from './overview.mjs';
import { fetchOsmPeaks, pickPeaks, labelSide } from './peaks.mjs';

const arg = (name, dflt) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : dflt; };
const FIT_DIR = arg('--fit', 'data-raw/ski/garmin/fit');
const TILE_DIR = arg('--tiles', 'data-raw/ski/tiles');
const OSM_DIR = 'scripts/ski/osm-peaks'; // public OSM data, committed so re-runs need no network
const CHECK = process.argv.includes('--check');
const OUT_JSON = 'src/data/ski/atlas.json';
const OUT_TERRAIN = 'public/ski';
const TRACK_STEP = 1; // map units (~28 m) between kept track points

// 1. read, assign, split
const acts = [];
for (const f of fs.readdirSync(FIT_DIR).filter(f => f.endsWith('.fit')).sort()) {
  const a = await readActivity(path.join(FIT_DIR, f));
  if (!a) { console.log(`skip ${f}: no GPS points`); continue; }
  const { regionId, resort } = assignResort(a.id, a.points, REGIONS);
  const points = trimEnds(a.points);
  const { runs, lifts } = splitRunsLifts(points);
  acts.push({
    id: a.id, regionId, resort, points, runs, lifts,
    // maxAlt is filled from the terrain model once the panel grid exists (step 2)
    day: { date: localDate(a.points[0].t), descent: a.descent, runs: countRuns(runs), maxAlt: NaN },
  });
}
console.log(`${acts.length} activities`);

if (CHECK) {
  const ref = JSON.parse(fs.readFileSync('data-raw/ski/resorts-by-activity.json', 'utf8'));
  const alias = { Cervinia: 'Breuil-Cervinia' };
  const bad = acts.filter(a => ref[a.id] && (alias[ref[a.id]] ?? ref[a.id]) !== a.resort);
  for (const a of bad) console.log(`mismatch ${a.id}: prototype ${ref[a.id]}, now ${a.resort}`);
  console.log(`check: ${bad.length} mismatches`);
}

// 2. per region: panels, terrain, tracks, labels
fs.mkdirSync(OUT_TERRAIN, { recursive: true });
fs.mkdirSync(OSM_DIR, { recursive: true });
const bboxOf = pts => ({ w: Math.min(...pts.map(p => p.lon)), e: Math.max(...pts.map(p => p.lon)), s: Math.min(...pts.map(p => p.lat)), n: Math.max(...pts.map(p => p.lat)) });
const r1 = v => Math.round(v * 10) / 10;
const out = [];
for (const region of REGIONS) {
  const ra = acts.filter(a => a.regionId === region.id);
  if (!ra.length) continue;
  const resortNames = [...new Set(ra.map(a => a.resort))];
  const boxes = resortNames.map(name => ({ resort: name, ...bboxOf(ra.filter(a => a.resort === name).flatMap(a => a.points)) }));
  const frames = framePanels(boxes);
  const panels = [];
  for (const [k, frame] of frames.entries()) {
    const id = `${region.id}-${k + 1}`;
    const proj = makeProjection({ lat: frame.n, lon: frame.w });
    await ensureTiles(frame, TILE_DIR);
    const grid = elevationGrid(frame, TILE_DIR);
    fs.writeFileSync(`${OUT_TERRAIN}/${id}.terrain.svg`, terrainSvg({ w: grid.w, h: grid.h, contours: contourPaths(grid), shadePng: hillshadePng(grid) }));
    const xy = p => proj.toXY(p.lon, p.lat);
    const inFrame = ([x, y]) => x >= 0 && y >= 0 && x <= grid.w && y <= grid.h;
    const panelActs = ra.filter(a => frame.resorts.includes(a.resort));
    for (const a of panelActs) {
      a.day.maxAlt = Math.round(Math.max(...a.points.map(p => sampleGrid(grid, ...xy(p))).filter(Number.isFinite)));
    }
    let peakSource = region.peaks;
    if (region.peaks === 'osm') {
      try { peakSource = await fetchOsmPeaks(frame, `${OSM_DIR}/${id}.json`); }
      catch (e) { console.warn(`warn ${id}: no peak labels this run (${e.message.slice(0, 80)}); rerun later to add them`); peakSource = []; }
    }
    const peakXY = peakSource.map(p => { const [x, y] = xy(p); return { name: p.name, alt: p.alt, x: r1(x), y: r1(y) }; });
    fs.writeFileSync(`${OUT_TERRAIN}/${id}.tracks.svg`, tracksSvg({
      w: grid.w, h: grid.h,
      runs: panelActs.flatMap(a => a.runs.map(s => toPathD(s.map(xy), TRACK_STEP))).filter(Boolean),
      lifts: panelActs.flatMap(a => a.lifts.map(s => toPathD(s.map(xy), TRACK_STEP))).filter(Boolean),
    }));
    panels.push({
      id, w: grid.w, h: grid.h, terrain: `/ski/${id}.terrain.svg`,
      tracks: `/ski/${id}.tracks.svg`,
      peakCandidates: peakXY, fixedPeaks: region.peaks !== 'osm', // picked in step 3, once the scale is known
      resorts: region.resorts.filter(r => resortNames.includes(r.name))
        .map(r => { const [x, y] = xy(r); return { name: r.name, x: r1(x), y: r1(y) }; })
        .filter(r => inFrame([r.x, r.y])),
    });
  }
  out.push({
    id: region.id, name: region.name, area: region.area,
    resorts: region.resorts.map(r => r.name).filter(n => resortNames.includes(n)),
    stats: summarise(ra.map(a => a.day)), panels,
  });
}

// 3. order, number, totals, write
out.sort((a, b) => b.stats.days - a.stats.days || b.stats.descent - a.stats.descent);
out.forEach((r, k) => { r.numeral = toRoman(k + 1); });
const allDays = acts.map(a => a.day);
const total = summarise(allDays);
// Peak labels: phone is the tightest case (12 px labels on a ~335 px map column).
const maxPanelW = Math.max(...out.flatMap(r => r.panels.map(p => p.w)));
const PHONE_PX_PER_UNIT = 335 / maxPanelW;
for (const r of out) for (const p of r.panels) {
  // resorts always keep their label; 'b' (below) is the fallback when no side fits
  for (const res of p.resorts) res.side = labelSide(res, p, PHONE_PX_PER_UNIT) ?? 'b';
  const opts = { avoid: p.resorts, pxPerUnit: PHONE_PX_PER_UNIT };
  p.peaks = p.fixedPeaks
    ? pickPeaks(p.peakCandidates, p, { ...opts, max: 5, inset: 20, minSpacing: 0 })
    : pickPeaks(p.peakCandidates, p, opts);
  if (!p.peaks.length) console.warn(`summary: ${p.id} has no peak labels`);
  delete p.peakCandidates; delete p.fixedPeaks;
}
// 4. overview of the whole Alps, plus a Europe locator showing where it sits
const ovFrame = overviewFrame(acts.flatMap(a => a.points));
const ovProj = makeProjection({ lat: ovFrame.n, lon: ovFrame.w }, OVERVIEW_M_PER_UNIT, (ovFrame.n + ovFrame.s) / 2);
await ensureTiles(ovFrame, TILE_DIR, 8);
const ovGrid = elevationGrid(ovFrame, TILE_DIR, 8, { mPerUnit: OVERVIEW_M_PER_UNIT, refLat: (ovFrame.n + ovFrame.s) / 2 });
fs.writeFileSync(`${OUT_TERRAIN}/overview.terrain.svg`, terrainSvg({
  w: ovGrid.w, h: ovGrid.h, contours: contourPaths(ovGrid, OVERVIEW_CONTOUR_STEP, 3),
  shadePng: hillshadePng(ovGrid, 6), shadeOpacity: 0.1,
}));
const ovXY = p => ovProj.toXY(p.lon, p.lat);
fs.writeFileSync(`${OUT_TERRAIN}/overview.tracks.svg`, tracksSvg({
  w: ovGrid.w, h: ovGrid.h, lifts: [], runWidth: 2.2, runOpacity: 0.45,
  runs: acts.flatMap(a => a.runs.map(s => toPathD(s.map(ovXY), 1))).filter(Boolean),
}));
const OV_PHONE = 335 / ovGrid.w;
const visited = new Set(acts.map(a => a.resort));
const ovResorts = REGIONS.flatMap(r => r.resorts).filter(r => visited.has(r.name))
  .map(r => { const [x, y] = ovXY(r); return { name: r.name, x: r1(x), y: r1(y) }; });
// numerals are placed twice: at desktop scale (~1 px per unit, 19 px type) and at phone scale
const OV_DESK = 1;
const dotBox = (m, ppu = OV_PHONE) => ({ x0: m.x - 4 / ppu, x1: m.x + 4 / ppu, y0: m.y - 4 / ppu, y1: m.y + 4 / ppu });
const centroids = out.map(r => {
  const pts = REGIONS.find(c => c.id === r.id).resorts.filter(x => r.resorts.includes(x.name)).map(ovXY);
  return { id: r.id, numeral: r.numeral, x: pts.reduce((s, p) => s + p[0], 0) / pts.length, y: pts.reduce((s, p) => s + p[1], 0) / pts.length };
});
const ovRegions = placeNumerals(centroids, ovGrid, OV_PHONE, ovResorts.map(m => dotBox(m)));
const ovRegionsDesk = placeNumerals(centroids, ovGrid, OV_DESK, ovResorts.map(m => dotBox(m, OV_DESK)), 19);
// the locator sits in the bottom-right corner, 15% of the map wide (min 84 px on a phone)
const lw = Math.max(0.15 * ovGrid.w, 84 / OV_PHONE);
const locBox = { x0: ovGrid.w - lw - 8 / OV_PHONE, x1: ovGrid.w, y0: ovGrid.h - lw - 8 / OV_PHONE, y1: ovGrid.h };
const ovCities = pickPeaks(OVERVIEW_CITIES.map(c => { const [x, y] = ovXY(c); return { name: c.name, alt: -c.rank, x: r1(x), y: r1(y) }; }),
  ovGrid, { max: 10, inset: 0, minSpacing: 0, pxPerUnit: OV_PHONE,
    avoidBoxes: [...ovRegions.map(r => numeralBox(r, OV_PHONE)), ...ovResorts.map(m => dotBox(m)), locBox] })
  .map(({ name, x, y, side }) => ({ name, x, y, side }));

await ensureTiles(LOCATOR.frame, TILE_DIR, LOCATOR.zoom);
const locGrid = elevationGrid(LOCATOR.frame, TILE_DIR, LOCATOR.zoom, { mPerUnit: LOCATOR.mPerUnit, refLat: LOCATOR.refLat });
const locProj = makeProjection({ lat: LOCATOR.frame.n, lon: LOCATOR.frame.w }, LOCATOR.mPerUnit, LOCATOR.refLat);
const [bx0, by0] = locProj.toXY(ovFrame.w, ovFrame.n), [bx1, by1] = locProj.toXY(ovFrame.e, ovFrame.s);
fs.writeFileSync(`${OUT_TERRAIN}/locator.svg`,
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${locGrid.w} ${locGrid.h}" width="${locGrid.w}" height="${locGrid.h}">`
  + `<path d="${landPath(locGrid)}" fill="#D0D0CA" fill-opacity=".6"/>`
  + `<rect x="${r1(bx0)}" y="${r1(by0)}" width="${r1(bx1 - bx0)}" height="${r1(by1 - by0)}" fill="none" stroke="#1B1D21" stroke-width="1" vector-effect="non-scaling-stroke"/></svg>`);

const atlas = {
  firstMonth: allDays.map(d => d.date).sort()[0].slice(0, 7),
  maxPanelW,
  totals: { days: total.days, regions: out.length, resorts: new Set(acts.map(a => a.resort)).size, descent: total.descent, highest: Math.max(...out.map(r => r.stats.highest)) },
  overview: {
    w: ovGrid.w, h: ovGrid.h, mPerUnit: OVERVIEW_M_PER_UNIT, locatorAspect: r1(locGrid.w / locGrid.h * 100) / 100,
    terrain: '/ski/overview.terrain.svg', tracks: '/ski/overview.tracks.svg', locator: '/ski/locator.svg',
    regions: ovRegionsDesk.map(({ id, numeral, x, y }, k) => ({ id, numeral, x, y, mx: ovRegions[k].x, my: ovRegions[k].y })),
    resorts: ovResorts, cities: ovCities,
  },
  regions: out.map(({ id, numeral, name, area, resorts, stats, panels }) => ({ id, numeral, name, area, resorts, stats, panels })),
};
fs.mkdirSync(path.dirname(OUT_JSON), { recursive: true });
fs.writeFileSync(OUT_JSON, JSON.stringify(atlas));
for (const r of atlas.regions) {
  console.log(`${r.numeral.padEnd(4)} ${r.name.padEnd(32)} ${String(r.stats.days).padStart(2)} d ${String(r.stats.runs).padStart(4)} runs ${String(r.stats.descent).padStart(6)} m  max ${r.stats.highest}  panels ${r.panels.map(p => `${p.w}x${p.h}`).join(' ')}`);
}
console.log(`overview ${atlas.overview.w}x${atlas.overview.h}, terrain ${Math.round(fs.statSync(`${OUT_TERRAIN}/overview.terrain.svg`).size / 1024)} KB, cities ${ovCities.map(c => c.name).join(' ')}`);
console.log(`totals`, atlas.totals, `maxPanelW ${atlas.maxPanelW}`, `json ${Math.round(fs.statSync(OUT_JSON).size / 1024)} KB`);
