// Node side of terrain: download/cache tiles on disk, read them back, encode PNGs.
import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { tilesFor } from '../../src/lib/atlas/terrain.mjs';

const tileUrl = (z, x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;

export async function ensureTiles(bbox, dir, z = 12) {
  fs.mkdirSync(dir, { recursive: true });
  for (const { x, y } of tilesFor(bbox, z)) {
    const file = path.join(dir, `${z}_${x}_${y}.png`);
    if (fs.existsSync(file)) continue;
    const res = await fetch(tileUrl(z, x, y));
    if (!res.ok) throw new Error(`terrain tile ${z}/${x}/${y}: HTTP ${res.status}`);
    fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  }
}

/** A getTile(tx, ty) reading cached PNG tiles; missing files are null (allowMissing) or throw. */
export function diskTiles(dir, z, { allowMissing = false } = {}) {
  return (tx, ty) => {
    const file = path.join(dir, `${z}_${tx}_${ty}.png`);
    if (fs.existsSync(file)) return PNG.sync.read(fs.readFileSync(file)).data;
    if (allowMissing) return null;
    throw new Error(`missing terrain tile ${file}`);
  };
}

export function pngDataUrl({ width, height, rgba }) {
  const png = new PNG({ width, height });
  png.data.set(rgba);
  return `data:image/png;base64,${PNG.sync.write(png).toString('base64')}`;
}
