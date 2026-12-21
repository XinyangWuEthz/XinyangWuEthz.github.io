// One map = terrain (hillshade + contours, desktop and phone) plus line layers, from a frame and
// a tile getter. Shared by the Atlas build (disk tiles, pngjs) and the poster tool (fetched tiles,
// canvas encoder). Labels are placed by the caller, which knows the scale they are read at.
import { PHONE_LINE } from './style.mjs';
import { makeProjection } from './project.mjs';
import { elevationGrid, hillshade, contourPaths, terrainSvg } from './terrain.mjs';
import { toPathD } from './paths.mjs';
import { linesSvg } from './lines.mjs';

// getTile(tx, ty) -> terrarium RGBA tile at `zoom`, or null if missing; encodePng({ width, height, rgba }) -> data URL or a Promise of one.
// lineSets: { name, lines: { lon, lat }[][], minStep, ...layer style (see linesSvg) }[].
// A line set can supply phoneStyle overrides to draw the same projected paths at phone scale.
// phone: false skips both phone layers for callers that only draw desktop.
// Undefined style values fall through to the defaults of elevationGrid, hillshade and terrainSvg.
export async function renderMap({ frame, mPerUnit, refLat = frame.n, zoom = 12, getTile, encodePng,
  terrain: { step, phoneStep, minStep = 3, exaggerate, shadeOpacity, fade, core }, lineSets = [], phone = true }) {
  const proj = makeProjection({ lat: frame.n, lon: frame.w }, mPerUnit, refLat);
  const grid = elevationGrid(frame, getTile, zoom, { mPerUnit, refLat });
  const { w, h } = grid;
  const shadeHref = await encodePng(hillshade(grid, exaggerate));
  const terrainFor = (s, line) => terrainSvg({ w, h, core, contours: contourPaths(grid, s, minStep), shadeHref, shadeOpacity, fade, line });
  const xy = p => proj.toXY(p.lon, p.lat);
  const layers = lineSets.map(({ lines, minStep: lineStep, ...style }) =>
    ({ ...style, paths: lines.map(l => toPathD(l.map(xy), lineStep)).filter(Boolean) }));
  return {
    w, h, proj, grid,
    terrainSvg: terrainFor(step), terrainPhoneSvg: phone ? terrainFor(phoneStep, PHONE_LINE) : null,
    linesSvg: linesSvg({ w, h, layers }),
    linesPhoneSvg: phone && layers.some(l => l.phoneStyle)
      ? linesSvg({ w, h, layers: layers.map(l => ({ ...l, ...l.phoneStyle })) })
      : null,
  };
}
