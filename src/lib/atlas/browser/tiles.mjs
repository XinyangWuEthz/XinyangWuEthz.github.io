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
// 403/404 tiles (open sea, outside coverage) are left out; other failures reject, and no further tiles
// start. Each tile (request and body) is aborted after timeoutMs: "terrain tile z/x/y: timed out".
export async function fetchTiles(list, { timeoutMs = 30000, fetch = globalThis.fetch } = {}) {
  const out = new Map();
  const queue = [...list];
  let failed = false;
  const load = async (t, key) => {
    const ctl = new AbortController();
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => { ctl.abort(); reject(new Error(`terrain tile ${key}: timed out`)); }, timeoutMs);
    });
    const work = (async () => {
      const res = await cached(`tile:${key}`, () => fetch(url(t), { signal: ctl.signal }));
      if (res.status === 403 || res.status === 404) return null;
      if (!res.ok) throw new Error(`terrain tile ${key}: HTTP ${res.status}`);
      return res.blob();
    })();
    work.catch(() => {});   // the timeout may win the race
    try { return await Promise.race([work, timeout]); } finally { clearTimeout(timer); }
  };
  const worker = async () => {
    for (let t; !failed && (t = queue.shift()); ) {
      const key = `${t.z}/${t.x}/${t.y}`;
      try {
        const blob = await load(t, key);
        if (blob) out.set(key, await decode(blob));
      } catch (e) { failed = true; throw e; }
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARALLEL, queue.length) }, worker));
  return out;
}
