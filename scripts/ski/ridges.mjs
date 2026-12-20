// Offline illustrations for the index: the Node side of the engraving in
// src/lib/atlas/ridge.mjs. Summit tiles come from disk, the masks go to webp.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { summitGrid } from '../../src/lib/atlas/terrain.mjs';
import { VIEWS, project, sampleFloor, engrave } from '../../src/lib/atlas/ridge.mjs';
import { diskTiles } from './tiles.mjs';

function selectView(id, panel, tileDir) {
  const view = VIEWS[id];
  if (view) {
    const grid = summitGrid(view, view.width, diskTiles(tileDir, 12, { allowMissing: true }));
    const camera = project(grid, 180 / grid.mPerUnit, view.bearing);
    // Ignore small holes in the outer fade; never draw a missing valley.
    if (camera && Number.isFinite(sampleFloor(camera.height, view.width))) return { ...view, ...camera };
    console.warn(`ridge ${id}: incomplete summit tiles, using panel terrain`);
  }
  const size = Math.min(panel.w, panel.h);
  const camera = project(panel, size * 0.18);
  const width = size * panel.mPerUnit * 0.48;
  const relief = Math.max(300, (camera.peak - sampleFloor(camera.height, width)) * 0.85);
  return { ...camera, width, relief, seed: 0 };
}

function mask(alpha, width, height, file) {
  return sharp({ create: { width, height, channels: 3, background: '#000' } })
    .joinChannel(Buffer.from(alpha.buffer, alpha.byteOffset, alpha.byteLength), { raw: { width, height, channels: 1 } })
    .webp({ lossless: true, effort: 5 }).toFile(file);
}

export async function writeRidge(id, panel, tileDir, outDir) {
  const { ink, silhouette, width, height } = engrave(selectView(id, panel, tileDir));
  fs.mkdirSync(outDir, { recursive: true });
  await mask(ink, width, height, path.join(outDir, `${id}.webp`));
  await mask(silhouette, width, height, path.join(outDir, `${id}-silhouette.webp`));
}
