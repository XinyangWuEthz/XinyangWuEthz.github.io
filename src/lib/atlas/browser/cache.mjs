// Cache API wrapper. Keys are plain strings (`tile:12/2135/1456`, `overpass:<resort id>`), mapped
// to synthetic same-origin URLs. producer() returns a Promise<Response> (e.g. a fetch); cached()
// returns a Response the caller may consume once. Only ok responses are stored, stamped with an
// `x-cached-at` header (ms since 1970). With maxAgeMs, a hit older than that (or undated) is produced
// again and replaced; if that fails (rejects or answers not ok) the stale entry is served. Any Cache
// API failure (unavailable, private mode, quota) falls back to calling producer directly.
const NAME = 'ski-poster-v1';
const urlFor = key => `/__ski-poster-cache/${encodeURIComponent(key)}`;
const STAMP = 'x-cached-at';

async function stamped(res) {
  const headers = new Headers(res.headers);
  headers.set(STAMP, String(Date.now()));
  return new Response(await res.clone().blob(), { status: res.status, statusText: res.statusText, headers });
}

export async function cached(key, producer, { maxAgeMs } = {}) {
  let cache, stale = null;
  try {
    cache = await caches.open(NAME);
    const hit = await cache.match(urlFor(key));
    if (hit) {
      const at = Number(hit.headers.get(STAMP));
      if (maxAgeMs === undefined || (at > 0 && Date.now() - at <= maxAgeMs)) return hit;
      stale = hit;
    }
  } catch { cache = null; }
  let res;
  try {
    res = await producer();
  } catch (e) {
    if (stale) return stale;
    throw e;
  }
  if (!res.ok && stale) return stale;
  if (cache && res.ok) { try { await cache.put(urlFor(key), await stamped(res)); } catch { /* quota: serve uncached */ } }
  return res;
}
