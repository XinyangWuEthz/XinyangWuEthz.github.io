// Overpass client: POST form data=<query>, retry on network errors, bad status and non-JSON bodies.
export async function overpass(query, {
  fetch = globalThis.fetch, endpoint = 'https://overpass-api.de/api/interpreter', attempts = 3, headers = {},
  sleep = ms => new Promise(r => setTimeout(r, ms)),
} = {}) {
  let last;
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      const res = await fetch(endpoint, { method: 'POST', headers, body: new URLSearchParams({ data: query }) });
      const text = await res.text();
      if (res.ok) {
        try { return JSON.parse(text); } catch { /* an HTML/XML error page: retry */ }
      }
      last = new Error(`Overpass ${endpoint}: HTTP ${res.status} ${text.slice(0, 160).replace(/\s+/g, ' ')}`);
    } catch (e) { last = e; }
    if (attempt < attempts - 1) await sleep(2000 * (attempt + 1));
  }
  throw last;
}
