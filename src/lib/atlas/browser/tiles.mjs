// Terrarium terrain tiles for the browser (main thread or worker): fetch via the cache, decode to RGBA.
import { cached } from './cache.mjs';

const url = ({ z, x, y }) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;
const PARALLEL = 6;

async function decode(blob) {
  // No colour management or alpha premultiplication: the RGB channels encode elevation.
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const ctx = new OffscreenCanvas(bmp.width, bmp.height).getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bmp, 0, 0);
  const data = ctx.getImageData(0, 0, bmp.width, bmp.height).data;
  bmp.close();
  return data;
}

// list: { z, x, y }[] (from tilesFor) -> Map<'z/x/y', Uint8ClampedArray(256*256*4)>.
// 403/404 tiles (open sea, outside coverage) are left out; other failures reject.
export async function fetchTiles(list) {
  const out = new Map();
  const queue = [...list];
  const worker = async () => {
    for (let t; (t = queue.shift()); ) {
      const key = `${t.z}/${t.x}/${t.y}`;
      const res = await cached(`tile:${key}`, () => fetch(url(t)));
      if (res.status === 403 || res.status === 404) continue;
      if (!res.ok) throw new Error(`terrain tile ${key}: HTTP ${res.status}`);
      out.set(key, await decode(await res.blob()));
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARALLEL, queue.length) }, worker));
  return out;
}
