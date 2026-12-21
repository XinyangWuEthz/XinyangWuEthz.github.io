// Ski Atlas pipeline: local FIT files + terrain tiles -> src/data/ski/atlas.json and
// public/ski/{*.svg,ridges/*.webp}. Run by hand when new ski days are added:
//   node scripts/ski/build.mjs [--fit DIR] [--tiles DIR] [--check]
import fs from 'node:fs';
import path from 'node:path';
import { regions as REGIONS, OVERVIEW_CITIES, LOCATOR, DETAIL, LABEL_SIDES } from './config.mjs';
import { OVERVIEW_M_PER_UNIT, OVERVIEW_CONTOUR_STEP, OVERVIEW_PAD, OVERVIEW_FADE, PHONE_CONTOUR, PANEL_FADE, CONTOUR_STEP } from '../../src/lib/atlas/style.mjs';
import { readActivity } from './fit.mjs';
import { assignResort } from './assign.mjs';
import { countRuns } from '../../src/lib/atlas/segments.mjs';
import { drawnDay } from './day.mjs';
import { localDate, summarise, toRoman } from './stats.mjs';
import { framePanels } from '../../src/lib/atlas/panels.mjs';
import { makeProjection } from '../../src/lib/atlas/project.mjs';
import { LIFT_LAYER, runLayer } from '../../src/lib/atlas/lines.mjs';
import { renderMap } from '../../src/lib/atlas/render.mjs';
import { elevationGrid, sampleGrid, landPath } from '../../src/lib/atlas/terrain.mjs';
import { ensureTiles, diskTiles, pngDataUrl } from './tiles.mjs';
import { boundsOf, overviewFrame, placeNumerals, numeralBox } from '../../src/lib/atlas/overview.mjs';
import { fetchOsmPeaks } from './peaks.mjs';
import { pickPeaks, labelSide, labelBox, placeLabels } from '../../src/lib/atlas/labels.mjs';
import { writeRidge } from './ridges.mjs';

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
  const { points, runs, lifts } = drawnDay(a.points);
  acts.push({
    id: a.id, regionId, resort, points, runs, lifts,
    // maxAlt is filled from the terrain model once the panel grid exists (step 2)
    day: { date: localDate(a.points[0].t), distance: a.distance, descent: a.descent, runs: countRuns(runs), maxAlt: NaN },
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

const r1 = v => Math.round(v * 10) / 10;
// One map through renderMap, from tiles on disk.
const renderFromDisk = opts => renderMap({ ...opts, getTile: diskTiles(TILE_DIR, opts.zoom ?? 12), encodePng: pngDataUrl });
// The ink filter scales with the viewBox and blurs small areas when enlarged.
// Keep screen strokes crisp and let overlapping runs build up the blue.
const trackSets = (days, { lifts = true, minStep, runWidth = 1.85, runOpacity = 0.4, phoneWidth = 1.85, phoneOpacity = 0.45 }) => [
  { ...LIFT_LAYER, minStep, lines: lifts ? days.flatMap(a => a.lifts) : [], phoneStyle: { width: 0.85 } },
  {
    ...runLayer(runWidth, runOpacity), ink: false, minStep, lines: days.flatMap(a => a.runs),
    // In an external SVG, vw follows the image width, including the small ridge previews.
    phoneStyle: { width: `clamp(1px, .85vw, ${phoneWidth}px)`, opacity: phoneOpacity },
  },
];
// Desktop and phone use the same map frame and track geometry.
function writeMap(name, map) {
  fs.writeFileSync(`${OUT_TERRAIN}/${name}.terrain.svg`, map.terrainSvg);
  fs.writeFileSync(`${OUT_TERRAIN}/${name}.terrain-m.svg`, map.terrainPhoneSvg);
  fs.writeFileSync(`${OUT_TERRAIN}/${name}.tracks.svg`, map.linesSvg);
  fs.writeFileSync(`${OUT_TERRAIN}/${name}.tracks-m.svg`, map.linesPhoneSvg);
  return {
    terrain: `/ski/${name}.terrain.svg`, terrainPhone: `/ski/${name}.terrain-m.svg`,
    tracks: `/ski/${name}.tracks.svg`, tracksPhone: `/ski/${name}.tracks-m.svg`,
  };
}
const out = [];
for (const region of REGIONS) {
  const ra = acts.filter(a => a.regionId === region.id);
  if (!ra.length) continue;
  const resortNames = [...new Set(ra.map(a => a.resort))];
  const boxes = resortNames.map(name => ({ resort: name, ...boundsOf(ra.filter(a => a.resort === name).flatMap(a => a.points)) }));
  const frames = framePanels(boxes);
  const panels = [];
  let largestGrid;
  for (const [k, frame] of frames.entries()) {
    const id = `${region.id}-${k + 1}`;
    const panelActs = ra.filter(a => frame.resorts.includes(a.resort));
    await ensureTiles(frame, TILE_DIR);
    const map = await renderFromDisk({
      frame, terrain: { step: CONTOUR_STEP, phoneStep: PHONE_CONTOUR.panel, fade: PANEL_FADE },
      lineSets: trackSets(panelActs, { minStep: TRACK_STEP }),
    });
    const { grid, proj } = map;
    if (!largestGrid || grid.data.length > largestGrid.data.length) largestGrid = grid;
    const mapFiles = writeMap(id, map);
    const xy = p => proj.toXY(p.lon, p.lat);
    const inFrame = ([x, y]) => x >= 0 && y >= 0 && x <= grid.w && y <= grid.h;
    for (const a of panelActs) {
      let highest = -Infinity;
      for (const point of a.points) {
        const alt = sampleGrid(grid, ...xy(point));
        if (Number.isFinite(alt)) highest = Math.max(highest, alt);
      }
      if (!Number.isFinite(highest)) throw new Error(`No terrain samples for ${id}`);
      a.day.maxAlt = Math.round(highest);
    }
    let peakSource = region.peaks;
    if (region.peaks === 'osm') {
      try { peakSource = await fetchOsmPeaks(frame, `${OSM_DIR}/${id}.json`); }
      catch (e) { console.warn(`warn ${id}: no peak labels this run (${e.message.slice(0, 80)}); rerun later to add them`); peakSource = []; }
    }
    const peakXY = peakSource.map(p => { const [x, y] = xy(p); return { name: p.name, alt: p.alt, x: r1(x), y: r1(y) }; });
    panels.push({
      id, w: grid.w, h: grid.h, ...mapFiles,
      peakCandidates: peakXY, fixedPeaks: region.peaks !== 'osm', // picked in step 3, once the scale is known
      resorts: region.resorts.filter(r => resortNames.includes(r.name))
        .map(r => { const [x, y] = xy(r); return { name: r.name, x: r1(x), y: r1(y) }; })
        .filter(r => inFrame([r.x, r.y])),
    });
  }
  await writeRidge(region.id, largestGrid, TILE_DIR, path.join(OUT_TERRAIN, 'ridges'));
  out.push({
    id: region.id, name: region.name, area: region.area,
    resorts: region.resorts.map(r => r.name).filter(n => resortNames.includes(n)),
    stats: summarise(ra.map(a => a.day)), panels,
  });
}

// 3. order, number, totals, write
out.sort((a, b) => b.stats.days - a.stats.days || b.stats.descent - a.stats.descent);
out.forEach((r, k) => { r.numeral = toRoman(k + 1); });
// Count a day spent in two regions only once on their shared map.
function mapTotals(activities) {
  const { days, distance, descent, highest } = summarise(activities.map(a => a.day));
  return {
    days,
    regions: new Set(activities.map(a => a.regionId)).size,
    resorts: new Set(activities.map(a => a.resort)).size,
    distance, descent, highest,
  };
}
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
  // hand-set sides win over the generated ones (applied after picking, so which peaks are shown is unchanged)
  const marks = [...p.peaks, ...p.resorts];
  for (const m of marks) if (LABEL_SIDES[m.name]) m.side = LABEL_SIDES[m.name];
  const dotR = 4 / PHONE_PX_PER_UNIT;
  for (const m of marks) {
    if (!LABEL_SIDES[m.name]) continue;
    const b = labelBox(m, PHONE_PX_PER_UNIT, m.side);
    const hit = o => o !== m && b.x0 < o.x1 && o.x0 < b.x1 && b.y0 < o.y1 && o.y0 < b.y1;
    const other = marks.find(o => o !== m && (hit(labelBox(o, PHONE_PX_PER_UNIT, o.side))
      || hit({ x0: o.x - dotR, x1: o.x + dotR, y0: o.y - dotR, y1: o.y + dotR })));
    if (other) console.warn(`warn label ${m.name}: hand-set side ${m.side} collides`);
  }
  delete p.peakCandidates; delete p.fixedPeaks;
}
// 4. overview of the whole Alps, plus a Europe locator showing where it sits
const ovFrame = overviewFrame(acts.flatMap(a => a.points), OVERVIEW_PAD);
await ensureTiles(ovFrame, TILE_DIR, 8);
const ovMap = await renderFromDisk({
  frame: ovFrame, mPerUnit: OVERVIEW_M_PER_UNIT, refLat: (ovFrame.n + ovFrame.s) / 2, zoom: 8,
  terrain: { step: OVERVIEW_CONTOUR_STEP, phoneStep: PHONE_CONTOUR.overview, exaggerate: 6, shadeOpacity: 0.1, fade: OVERVIEW_FADE },
  lineSets: trackSets(acts, { lifts: false, minStep: 1, runWidth: 2.2, runOpacity: 0.45, phoneWidth: 1.4, phoneOpacity: 0.55 }),
});
const { grid: ovGrid, proj: ovProj } = ovMap;
const ovFiles = writeMap('overview', ovMap);
const ovXY = p => ovProj.toXY(p.lon, p.lat);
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
const locGrid = elevationGrid(LOCATOR.frame, diskTiles(TILE_DIR, LOCATOR.zoom), LOCATOR.zoom, { mPerUnit: LOCATOR.mPerUnit, refLat: LOCATOR.refLat });
const locProj = makeProjection({ lat: LOCATOR.frame.n, lon: LOCATOR.frame.w }, LOCATOR.mPerUnit, LOCATOR.refLat);
const [bx0, by0] = locProj.toXY(ovFrame.w, ovFrame.n), [bx1, by1] = locProj.toXY(ovFrame.e, ovFrame.s);
fs.writeFileSync(`${OUT_TERRAIN}/locator.svg`,
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${locGrid.w} ${locGrid.h}" width="${locGrid.w}" height="${locGrid.h}">`
  + `<path d="${landPath(locGrid)}" fill="#D0D0CA" fill-opacity=".6"/>`
  + `<rect x="${r1(bx0)}" y="${r1(by0)}" width="${r1(bx1 - bx0)}" height="${r1(by1 - by0)}" fill="none" stroke="#1B1D21" stroke-width="1" vector-effect="non-scaling-stroke"/></svg>`);

// 5. detail map of the dense western Swiss cluster, outlined on the overview
const detActs = acts.filter(a => DETAIL.regions.includes(a.regionId));
const detFrame = overviewFrame(detActs.flatMap(a => a.points), DETAIL.pad);
const detRef = (detFrame.n + detFrame.s) / 2;
await ensureTiles(detFrame, TILE_DIR, DETAIL.zoom);
const detMap = await renderFromDisk({
  frame: detFrame, mPerUnit: DETAIL.mPerUnit, refLat: detRef, zoom: DETAIL.zoom,
  terrain: { step: DETAIL.contourStep, phoneStep: PHONE_CONTOUR.detail, minStep: 4, exaggerate: 3, shadeOpacity: 0.08, fade: DETAIL.fade },
  lineSets: trackSets(detActs, { lifts: false, minStep: 1, runWidth: 1.6, runOpacity: 0.35, phoneWidth: 1.15, phoneOpacity: 0.5 }),
});
const { grid: detGrid, proj: detProj } = detMap;
const detFiles = writeMap(DETAIL.id, detMap);
const detXY = p => detProj.toXY(p.lon, p.lat);
// labels that fit at the narrowest desktop width are always shown; the rest appear on hover or tap
const DET_PX = DETAIL.labelPx / detGrid.w;
const detVisited = new Set(detActs.map(a => a.resort));
const detMarks = REGIONS.filter(r => DETAIL.regions.includes(r.id)).flatMap(r => r.resorts
  .filter(x => detVisited.has(x.name)).map(x => { const [px, py] = detXY(x); return { name: x.name, regionId: r.id, alt: 0, x: r1(px), y: r1(py) }; }));
const DET_PHONE = DETAIL.phonePx / detGrid.w;
const detPhone = placeLabels(detMarks, detGrid, DET_PHONE);
const detResorts = placeLabels(detMarks, detGrid, DET_PX).map(({ name, regionId, x, y, side }, k) => ({ name, regionId, x, y, side, phoneSide: detPhone[k].side }));
const [dbx0, dby0] = ovXY({ lon: detFrame.w, lat: detFrame.n }), [dbx1, dby1] = ovXY({ lon: detFrame.e, lat: detFrame.s });

const atlas = {
  firstMonth: acts.map(a => a.day.date).sort()[0].slice(0, 7),
  maxPanelW,
  totals: mapTotals(acts),
  overview: {
    w: ovGrid.w, h: ovGrid.h, mPerUnit: OVERVIEW_M_PER_UNIT, locatorAspect: r1(locGrid.w / locGrid.h * 100) / 100,
    ...ovFiles, locator: '/ski/locator.svg',
    regions: ovRegionsDesk.map(({ id, numeral, x, y }, k) => ({ id, numeral, x, y, mx: ovRegions[k].x, my: ovRegions[k].y })),
    resorts: ovResorts, cities: ovCities,
    detailBox: { x: r1(dbx0), y: r1(dby0), w: r1(dbx1 - dbx0), h: r1(dby1 - dby0) },
  },
  detail: {
    id: DETAIL.id, name: DETAIL.name, regions: DETAIL.regions.filter(id => out.some(r => r.id === id)),
    totals: mapTotals(detActs),
    w: detGrid.w, h: detGrid.h, mPerUnit: DETAIL.mPerUnit, labelPxPerUnit: r1(DET_PX * 1000) / 1000, phonePxPerUnit: r1(DET_PHONE * 1000) / 1000,
    ...detFiles, resorts: detResorts,
  },
  regions: out.map(({ id, numeral, name, area, resorts, stats, panels }) => ({ id, numeral, name, area, resorts, stats, panels })),
};
fs.mkdirSync(path.dirname(OUT_JSON), { recursive: true });
fs.writeFileSync(OUT_JSON, JSON.stringify(atlas));
for (const r of atlas.regions) {
  console.log(`${r.numeral.padEnd(4)} ${r.name.padEnd(32)} ${String(r.stats.days).padStart(2)} d ${String(r.stats.runs).padStart(4)} runs ${String(r.stats.descent).padStart(6)} m  max ${r.stats.highest}  panels ${r.panels.map(p => `${p.w}x${p.h}`).join(' ')}`);
}
console.log(`overview ${atlas.overview.w}x${atlas.overview.h}, terrain ${Math.round(fs.statSync(`${OUT_TERRAIN}/overview.terrain.svg`).size / 1024)} KB, cities ${ovCities.map(c => c.name).join(' ')}`);
console.log(`detail ${detGrid.w}x${detGrid.h}, terrain ${Math.round(fs.statSync(`${OUT_TERRAIN}/${DETAIL.id}.terrain.svg`).size / 1024)} KB, labels ${detResorts.filter(r => r.side).length}/${detResorts.length}`);
console.log(`totals`, atlas.totals, `maxPanelW ${atlas.maxPanelW}`, `json ${Math.round(fs.statSync(OUT_JSON).size / 1024)} KB`);
