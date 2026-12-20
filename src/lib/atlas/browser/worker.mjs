// Module worker: the terrain half of renderMap (elevation grid, contours, hillshade).
// Request:  { id, frame, mPerUnit, refLat, zoom, terrain, tiles }
//   tiles = [['z/x/y', ArrayBuffer], ...] with the buffers in the transfer list (detaches them on
//   the sender: pass copies, e.g. data.slice().buffer, when the Map from fetchTiles is reused).
// Response: { id, w, h, terrainSvg } or { id, error }. Lines are drawn on the main thread.
import { renderMap } from '../render.mjs';
import { browserPng } from './raster.mjs';

self.onmessage = async ({ data: { id, frame, mPerUnit, refLat, zoom, terrain, tiles } }) => {
  try {
    const byKey = new Map(tiles.map(([k, buf]) => [k, new Uint8ClampedArray(buf)]));
    const r = await renderMap({
      frame, mPerUnit, refLat, zoom, terrain, phone: false, encodePng: browserPng,
      getTile: (tx, ty) => byKey.get(`${zoom}/${tx}/${ty}`) ?? null,
    });
    self.postMessage({ id, w: r.w, h: r.h, terrainSvg: r.terrainSvg });
  } catch (e) {
    self.postMessage({ id, error: String(e?.message ?? e) });
  }
};
