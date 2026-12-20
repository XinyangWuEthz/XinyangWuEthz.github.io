// Overpass client: POST form data=<query>. Failed attempts (network error, bad status, non-JSON body,
// timeout, or a "runtime error" remark) are retried, rotating through the endpoints. An aborted signal stops at once.
export const ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.openstreetmap.fr/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

// A short readable snippet of an error body: tags stripped, whitespace collapsed, at most 120 characters.
const snippet = text => text.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);

const abortError = () => Object.assign(new Error('Overpass request aborted'), { name: 'AbortError' });

export async function overpass(query, {
  fetch = globalThis.fetch, endpoints = ENDPOINTS, endpoint, attempts, headers = {}, timeoutMs = 30000,
  sleep = ms => new Promise(r => setTimeout(r, ms)), signal, onAnswer,
} = {}) {
  const list = endpoint ? [endpoint] : endpoints;
  attempts ??= list.length;
  // Rejects with AbortError when the caller's signal fires; the returned stop() detaches the listener.
  const watch = () => {
    let stop = () => {};
    const aborted = new Promise((_, reject) => {
      if (!signal) return;
      if (signal.aborted) return reject(abortError());
      const on = () => reject(abortError());
      signal.addEventListener('abort', on, { once: true });
      stop = () => signal.removeEventListener('abort', on);
    });
    aborted.catch(() => {});
    return { aborted, stop };
  };
  let last;
  for (let attempt = 0; attempt < attempts; attempt++) {
    if (signal?.aborted) throw abortError();
    const url = list[attempt % list.length];
    const ctl = new AbortController();
    let timedOut = false;
    let timer;
    const timeout = new Promise((_, reject) => { timer = setTimeout(() => { timedOut = true; ctl.abort(); reject(new Error(`Overpass ${url}: timed out after ${timeoutMs} ms`)); }, timeoutMs); });
    timeout.catch(() => {});
    const w = watch();
    try {
      const work = (async () => {
        const res = await fetch(url, { method: 'POST', headers, body: new URLSearchParams({ data: query }), signal: ctl.signal });
        const text = await res.text();
        if (res.ok) {
          let json;
          try { json = JSON.parse(text); } catch { /* an HTML/XML error page: retry */ }
          if (json !== undefined) {
            if (typeof json?.remark === 'string' && /runtime error/i.test(json.remark)) throw new Error(`Overpass ${url}: ${json.remark}`);
            return { json, url };
          }
        }
        throw new Error(`Overpass ${url}: HTTP ${res.status} ${snippet(text)}`);
      })();
      work.catch(() => {});
      const got = await Promise.race([work, timeout, w.aborted]);
      onAnswer?.(got.url);
      return got.json;
    } catch (e) {
      if (signal?.aborted) { ctl.abort(); throw abortError(); }
      last = timedOut ? new Error(`Overpass ${url}: timed out after ${timeoutMs} ms`) : e;
    } finally { clearTimeout(timer); w.stop(); }
    if (attempt < attempts - 1) {
      const w2 = watch();
      try { await Promise.race([sleep(2000 * (attempt + 1)), w2.aborted]); } finally { w2.stop(); }
    }
  }
  throw last;
}
