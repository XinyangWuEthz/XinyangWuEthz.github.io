// Module worker. Tiles come as [['z/x/y', ArrayBuffer], ...] with the buffers in the transfer list
// (detaches them on the sender: pass copies, e.g. data.slice().buffer, when the Map from fetchTiles
// is reused). Every job answers { id, ... } or { id, error }.
// - Terrain (no kind), the terrain half of renderMap (elevation grid, contours, hillshade):
//   { id, frame, mPerUnit, refLat, zoom, terrain, tiles } → { id, w, h, terrainSvg }. Lines are drawn
//   on the main thread.
// - { id, kind: 'summit', box, z, tiles } → { id, summit: { lat, lon } | null }: summit rule 3, with
//   z = boxZoom(box) and the box's tiles at z.
// - { id, kind: 'ridge', choice, summit, seed, tiles, scale } → { id, png, paper, w, h, name, alt, elevation, peakX }:
//   choice from chooseSummit, summit its { lat, lon }, tiles = ridgeTiles(summit, ridgeWidth(choice)). png is the
//   ink, paper the silhouette in the paper colour (laid under the ink); elevation the summit's terrain height, m.
//   Missing terrain answers { id, error: 'no terrain' }.
import { renderMap } from '../render.mjs';
import { browserPng } from './raster.mjs';
import { summitFromTiles, ridgeFromTiles, inkRgba, paperRgba } from './ridgeJob.mjs';

const tileMap = tiles => new Map(tiles.map(([k, buf]) => [k, new Uint8ClampedArray(buf)]));

async function terrainJob({ id, frame, mPerUnit, refLat, zoom, terrain, tiles }, { encodePng, render }) {
  const byKey = tileMap(tiles);
  const r = await render({
    frame, mPerUnit, refLat, zoom, terrain, phone: false, encodePng,
    getTile: (tx, ty) => byKey.get(`${zoom}/${tx}/${ty}`) ?? null,
  });
  return { id, w: r.w, h: r.h, terrainSvg: r.terrainSvg };
}

async function ridgeJob({ id, choice, summit, seed, tiles, scale }, { encodePng }) {
  const r = ridgeFromTiles({ choice, summit, seed, tiles: tileMap(tiles), scale });
  if (!r) return { id, error: 'no terrain' };
  const png = await encodePng({ width: r.w, height: r.h, rgba: inkRgba(r.ink) });
  const paper = await encodePng({ width: r.w, height: r.h, rgba: paperRgba(r.silhouette) });
  return { id, png, paper, w: r.w, h: r.h, name: r.name, alt: r.alt, elevation: Math.round(r.view.elevation), peakX: r.peakX };
}

/** One job → its answer. encodePng and render are replaceable for tests. */
export async function handle(data, { encodePng = browserPng, render = renderMap } = {}) {
  try {
    if (data.kind === undefined) return await terrainJob(data, { encodePng, render });
    if (data.kind === 'summit') return { id: data.id, summit: summitFromTiles(data.box, data.z, tileMap(data.tiles)) };
    if (data.kind === 'ridge') return await ridgeJob(data, { encodePng });
    throw new Error(`unknown worker job kind: ${data.kind}`);
  } catch (e) {
    return { id: data.id, error: String(e?.message ?? e) };
  }
}

if (typeof self !== 'undefined') self.onmessage = async ({ data }) => self.postMessage(await handle(data));
