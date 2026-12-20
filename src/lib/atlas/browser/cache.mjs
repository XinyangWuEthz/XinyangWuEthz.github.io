// Cache API wrapper. Keys are plain strings (`tile:12/2135/1456`, `overpass:<resort id>`), mapped
// to synthetic same-origin URLs. producer() returns a Promise<Response> (e.g. a fetch); cached()
// returns a Response the caller may consume once. Only ok responses are stored. Any Cache API
// failure (unavailable, private mode, quota) falls back to calling producer directly.
const NAME = 'ski-poster-v1';
const urlFor = key => `/__ski-poster-cache/${encodeURIComponent(key)}`;

export async function cached(key, producer) {
  let cache;
  try {
    cache = await caches.open(NAME);
    const hit = await cache.match(urlFor(key));
    if (hit) return hit;
  } catch { cache = null; }
  const res = await producer();
  if (cache && res.ok) { try { await cache.put(urlFor(key), res.clone()); } catch { /* quota: serve uncached */ } }
  return res;
}
