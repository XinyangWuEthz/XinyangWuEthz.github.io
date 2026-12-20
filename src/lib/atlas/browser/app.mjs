// The /ski/make/ page: search resorts, pick up to nine, preview the poster, download it as SVG or PNG.
//
// Pure half (exported, tested in Node): picks, the panel plan, composing the poster or the maps from
// whatever terrain and piste data has arrived. Browser half (`start`, browser globals only inside
// functions): the resort index, two serial work queues and the DOM.
//
// Work per pick: pistes come from Overpass, one request at a time across all picks (cached per resort as
// `overpass:<id>`); terrain is drawn per panel frame in the module worker (tiles fetched on the main
// thread), also one panel at a time. Each result is stored under its own key (resort id or panel frame),
// and a result only lands if its state object is still the current one, so a late answer for a removed
// or retried pick never overwrites newer data. The preview recomposes (debounced) whenever picks, title
// or data change. A failure affects only its panel: the poster composes without it.
//
// Every request ends: tiles abort after 30 s (tiles.mjs), Overpass attempts after 30 s each (overpass.mjs), a
// worker job with no answer after 90 s (the worker is restarted). Removing a pick aborts its Overpass request,
// so the queue moves on; the aborted result is dropped, not shown. Overpass answers are cached for 30 days.
//
// Dev hook, honoured only when the page itself runs on localhost / 127.0.0.1 / [::1] (devEndpoints):
// `?endpoints=<url>,<url>` sets the Overpass servers tried in turn (`?endpoint=<url>` is a list of one, e.g.
// `?endpoint=/no-such-path` for a 404) and skips the Overpass cache, to force "Piste data unavailable". On those hosts
// `window.__skiPoster.endpoints` (an array or "a,b"; `.endpoint` sets one) can be changed from the console (set it to
// null for the real servers) before pressing Retry. On any other host both are ignored, so a crafted link cannot send
// visitors' picks elsewhere.
import { searchResorts } from '../search.mjs';
import { overpass, ENDPOINTS } from '../overpass.mjs';
import { pisteQuery, parsePistes, pisteLineSets } from '../pistes.mjs';
import { groupPicks, posterStats, overviewMode, panelScale, overviewScale, outlineSvg } from '../poster.mjs';
import { tilesFor, elevationGrid } from '../terrain.mjs';
import { makeProjection } from '../project.mjs';
import { toPathD } from '../paths.mjs';
import { linesSvg } from '../lines.mjs';
import { pickPeaks } from '../labels.mjs';
import { overviewFrame } from '../overview.mjs';
import { layoutPoster, layoutMaps } from '../layout.mjs';
import { composePoster, composeMaps } from '../compose.mjs';
import { PANEL_FADE, OVERVIEW_FADE, OVERVIEW_PAD, PHONE_CONTOUR } from '../style.mjs';
import { cached } from './cache.mjs';
import { fetchTiles } from './tiles.mjs';
import { pngSize, maxPixels, rasterise } from './raster.mjs';

export const MAX_PICKS = 9;
export const LIMIT_NOTE = 'Up to nine resorts';
export const PISTES_FAILED = 'Piste data unavailable, try again';
export const MAP_FAILED = 'Map data unavailable, try again';
export const NO_RESULTS = 'No resorts found';
export const LOADING_NOTE = 'Some maps were still loading, so they are missing from this file.';
export const FAILED_NOTE = 'Some maps could not be drawn, so they are missing from this file.';
export const WORKER_TIMEOUT_MS = 90_000;           // a terrain job with no answer fails after this
const PISTE_MAX_AGE_MS = 30 * 864e5;                // Overpass answers are refetched after 30 days
const PNG = { w: 4961, h: 7016 };   // the poster page: A2 at 300 dpi
const PNG_LONG = PNG.h;              // every PNG's long side; a single map's page has its own proportions

// ---- picks ---------------------------------------------------------------------------------------------
/** Adds a pick unless it is already there; a tenth is refused with LIMIT_NOTE. */
export function addPick(picks, entry) {
  if (picks.some(p => p.id === entry.id)) return { picks };
  if (picks.length >= MAX_PICKS) return { picks, note: LIMIT_NOTE };
  return { picks: [...picks, entry] };
}

export const defaultTitle = picks => picks.map(p => p.name).join(' · ');

export function toRoman(n) {
  let s = '';
  for (const [v, r] of [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]) for (; n >= v; n -= v) s += r;
  return s;
}

// ---- plan: panels and overview, sized exactly as renderMap / elevationGrid size them ----------------------
const projFor = m => makeProjection({ lat: m.frame.n, lon: m.frame.w }, m.mPerUnit, m.refLat);

/** Map size in units for a frame, as elevationGrid computes it (so w × h equal the worker's). */
export function sizeFor(frame, mPerUnit, refLat) {
  const [W, H] = makeProjection({ lat: frame.n, lon: frame.w }, mPerUnit, refLat).toXY(frame.e, frame.s);
  return { w: Math.ceil(W), h: Math.ceil(H) };
}

const frameKey = f => `${f.w},${f.s},${f.e},${f.n}`;

/** Picks → numbered panels (overlapping picks share one), the overview (null for one pick) and the statistics. */
export function planPoster(picks) {
  const panels = groupPicks(picks).map((g, i) => {
    const frame = { w: g.box.w, e: g.box.e, s: g.box.s, n: g.box.n }, refLat = frame.n;
    const { mPerUnit, zoom, step } = panelScale(frame);
    return {
      key: `panel:${frameKey(frame)}`, entries: g.entries, box: g.box, frame, mPerUnit, zoom, step, refLat,
      ...sizeFor(frame, mPerUnit, refLat),
      numeral: toRoman(i + 1), name: g.entries.map(e => e.name).join(' · '), country: [...new Set(g.entries.map(e => e.country).filter(Boolean))].join(' · '),
    };
  });
  // option A: no overview for one panel, even when several overlapping picks make it up
  const mode = panels.length > 1 ? overviewMode(picks) : 'none';
  let overview = null;
  if (mode !== 'none') {
    const corners = picks.flatMap(e => [{ lon: e.box[0], lat: e.box[1] }, { lon: e.box[2], lat: e.box[3] }]);
    const frame = overviewFrame(corners, OVERVIEW_PAD), refLat = (frame.n + frame.s) / 2;
    const { mPerUnit, zoom, step } = overviewScale(frame);
    overview = { mode, key: `${mode}:${frameKey(frame)}`, frame, mPerUnit, zoom, step, refLat, ...sizeFor(frame, mPerUnit, refLat) };
  }
  return { picks, panels, overview, stats: picks.length ? posterStats(picks) : null };
}

// ---- panel content -------------------------------------------------------------------------------------
// Overlapping resorts return the same ways; draw each once.
const sig = points => points.map(p => `${p.lon},${p.lat}`).join(';');
function mergeParsed(list) {
  if (list.length === 1) return list[0];
  const uniq = items => [...new Map(items.map(it => [sig(it.points ?? [it]), it])).values()];
  return {
    pistes: uniq(list.flatMap(p => p.pistes)), lifts: uniq(list.flatMap(p => p.lifts)),
    peaks: [...new Map(list.flatMap(p => p.peaks).map(pk => [`${pk.name}@${pk.lon},${pk.lat}`, pk])).values()],
  };
}

/** The piste and lift layers of a panel, drawn exactly as renderMap draws its lineSets. */
export function panelLines(panel, parsedList) {
  const proj = projFor(panel), xy = p => proj.toXY(p.lon, p.lat);
  const merged = parsedList.length ? mergeParsed(parsedList) : { pistes: [], lifts: [] };
  const layers = pisteLineSets(merged).map(({ lines, minStep, ...style }) =>
    ({ ...style, paths: lines.map(l => toPathD(l.map(xy), minStep)).filter(Boolean) }));
  return linesSvg({ w: panel.w, h: panel.h, layers });
}

/** Map label for a resort: the part before the first "/", cut at a word with "…" past max characters
 *  (26, so a two-part name such as "Zermatt - Breuil-Cervinia" stays whole). */
export function shortName(name, max = 26) {
  const s = name.split('/')[0].trim() || name.trim();
  if (s.length <= max) return s;
  let out = '';
  for (const w of s.split(/\s+/)) {
    const next = out ? `${out} ${w}` : w;
    if (next.length > max - 1) break;
    out = next;
  }
  return `${(out || s.slice(0, max - 1)).replace(/[\s\-–—·,]+$/, '')}…`;
}

// Resort dots at each pick's position, labelled with the short name; up to four high, spaced peaks from the Overpass data.
function panelMarks(panel, parsedList) {
  const proj = projFor(panel), xy = (lon, lat) => { const [x, y] = proj.toXY(lon, lat); return { x, y }; };
  const inside = m => m.x >= 0 && m.y >= 0 && m.x <= panel.w && m.y <= panel.h;
  const resorts = panel.entries.map(e => ({ kind: 'resort', name: shortName(e.name), ...xy(e.at[0], e.at[1]) })).filter(inside);
  const candidates = (parsedList.length ? mergeParsed(parsedList).peaks : [])
    .map(p => ({ name: p.name, alt: p.alt, ...xy(p.lon, p.lat) })).filter(inside);
  const peaks = pickPeaks(candidates, { w: panel.w, h: panel.h }, { max: 4, inset: 30 })
    .map(p => ({ kind: 'peak', name: p.name, alt: p.alt, x: p.x, y: p.y }));
  return [...resorts, ...peaks];
}

// A panel whose terrain has not arrived (or failed) is drawn on plain paper: pistes, lifts, dots and labels.
// Each piste result gets a serial, so the memo never serves lines drawn from an older result for the same resort.
const serials = new WeakMap();
let nextSerial = 1;
const serialOf = o => { if (!serials.has(o)) serials.set(o, nextSerial++); return serials.get(o); };

const blankSvg = (w, h) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"></svg>`;

function composePanels(plan, terrain, pistes, memo) {
  const used = new Map();
  const panels = plan.panels.map(p => {
    const parsed = p.entries.map(e => pistes.get(e.id)).filter(Boolean);
    const key = `${p.key}|${p.entries.map(e => (pistes.has(e.id) ? `${e.id}#${serialOf(pistes.get(e.id))}` : `-${e.id}`)).join(',')}`;
    const drawn = memo?.get(key) ?? { linesSvg: panelLines(p, parsed), marks: panelMarks(p, parsed) };
    used.set(key, drawn);
    return {
      numeral: p.numeral, name: p.name, country: p.country, w: p.w, h: p.h, mPerUnit: p.mPerUnit,
      terrainSvg: terrain.get(p.key) ?? blankSvg(p.w, p.h), ...drawn,
    };
  });
  if (memo) { memo.clear(); for (const [k, v] of used) memo.set(k, v); }
  return panels;
}

function composeOverview(plan, terrain) {
  const ov = plan.overview;
  if (!ov) return undefined;
  const proj = projFor(ov);
  const dots = plan.panels.map(p => {
    const [x, y] = proj.toXY((p.frame.w + p.frame.e) / 2, (p.frame.s + p.frame.n) / 2);
    return { x, y, numeral: p.numeral };
  });
  const map = terrain.get(ov.key);   // absent while loading or failed: dots and numerals only
  return { mode: ov.mode, w: ov.w, h: ov.h, dots, ...(map ? { [ov.mode === 'outline' ? 'outlineSvg' : 'terrainSvg']: map } : {}) };
}

/**
 * The poster (kind 'poster') or the maps alone (kind 'maps', all panels or panel `only`) as one SVG.
 * terrain: Map<panel or overview key, svg>; pistes: Map<resort id, parsePistes output>; both may be partial.
 * memo (optional Map) keeps each panel's lines and marks between calls.
 */
export function posterSvg({ plan, terrain, pistes, title, fonts, kind = 'poster', only, memo }) {
  if (!plan.panels.length) throw new Error('posterSvg: no resorts picked');
  const panels = composePanels(plan, terrain, pistes, memo), overview = composeOverview(plan, terrain);
  const boxes = panels.map(p => ({ w: p.w, h: p.h }));
  const ovBox = overview && { mode: overview.mode, w: overview.w, h: overview.h };
  if (kind === 'maps') return composeMaps({ layout: layoutMaps({ panels: boxes, overview: ovBox, only }), overview, panels, fonts });
  return composePoster({ layout: layoutPoster({ panels: boxes, overview: ovBox }), title, stats: plan.stats, overview, panels, fonts });
}

/** PNG pixels for a composed SVG: its page (the root viewBox) with the long side PNG_LONG, scaled down to the
 *  device's pixel budget. The poster page gives 4961 × 7016. */
export function pngSizeFor(svg, maxPixels) {
  const [, , w, h] = svg.match(/^<svg[^>]*viewBox="([^"]+)"/)[1].split(/[\s,]+/).map(Number);
  const k = PNG_LONG / Math.max(w, h);
  return pngSize(Math.round(w * k), Math.round(h * k), { maxPixels });
}

/** The poster for the page: no embedded fonts (the page declares the same faces), so it stays light. */
export function previewSvg(args) {
  return posterSvg({ ...args, fonts: { plex: '', plexExt: '', fondamento: '' } }).replace(/<style>[\s\S]*?<\/style>/, '');
}

/** The Overpass endpoint list for the dev hook: on a local host, `value` ("a,b" or an array of URLs) as a
 *  non-empty array, otherwise null. On a local host absolute URLs on other origins are honoured too (only the
 *  developer's own machine runs the page there). */
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
export function devEndpoints(hostname, value) {
  if (!LOCAL_HOSTS.has(hostname) || !value) return null;
  const list = (Array.isArray(value) ? value : String(value).split(','))
    .filter(v => typeof v === 'string').map(v => v.trim()).filter(Boolean);
  return list.length ? list : null;
}

/** `list` with `endpoint` moved to the front (the rest keep their order); unchanged when it is not in the list. */
export function rotateTo(list, endpoint) {
  const i = list.indexOf(endpoint);
  return i <= 0 ? list : [...list.slice(i), ...list.slice(0, i)];
}

/**
 * Runs jobs in a lazily created worker: run(msg, transfer) posts { id, ...msg } and resolves with the answer
 * ({ id, ... }) or rejects with its { error }. A job with no answer after timeoutMs, or a worker error, rejects
 * every pending job and terminates the worker; the next run creates a new one. Answers from a terminated
 * worker are ignored. create() returns a Worker (or anything with postMessage / terminate / onmessage / onerror).
 */
export function workerClient(create, { timeoutMs = WORKER_TIMEOUT_MS } = {}) {
  let worker = null, nextId = 1;
  const pending = new Map();   // id → { resolve, reject, timer }
  const reset = error => {
    const w = worker;
    worker = null;
    const jobs = [...pending.values()];
    pending.clear();
    for (const p of jobs) { clearTimeout(p.timer); p.reject(error); }
    w?.terminate();
  };
  const current = () => {
    if (worker) return worker;
    const w = create();
    w.onmessage = ({ data }) => {
      if (w !== worker) return;   // a worker already replaced
      const p = pending.get(data?.id);
      if (!p) return;             // an answer nobody waits for any more
      pending.delete(data.id);
      clearTimeout(p.timer);
      if (data.error) p.reject(new Error(data.error)); else p.resolve(data);
    };
    w.onerror = e => {
      e?.preventDefault?.();
      if (w === worker) reset(new Error(e?.message || 'terrain worker failed'));
    };
    return (worker = w);
  };
  return {
    run: (msg, transfer) => new Promise((resolve, reject) => {
      const id = nextId++;
      const timer = setTimeout(() => {
        if (pending.has(id)) reset(new Error(`terrain worker: timed out after ${timeoutMs / 1000} s`));
      }, timeoutMs);
      pending.set(id, { resolve, reject, timer });
      try { current().postMessage({ id, ...msg }, transfer); } catch (e) {
        pending.delete(id);
        clearTimeout(timer);
        reject(e);
      }
    }),
    get pending() { return pending.size; },
    terminate: () => reset(new Error('terrain worker stopped')),
  };
}

/** One status line: 'error', 'done' (pistes and terrain drawn), 'loading' (a step in flight) or 'waiting' (a step queued, none in flight). */
export function resortStatus(pistes, terrain) {
  if (pistes?.status === 'error' || terrain?.status === 'error') return 'error';
  if (pistes?.status === 'ok' && terrain?.status === 'ok') return 'done';
  if (pistes?.status === 'loading' || terrain?.status === 'loading') return 'loading';
  return pistes?.status === 'queued' || terrain?.status === 'queued' ? 'waiting' : 'loading';
}
export const STATUS_TEXT = { done: 'Drawn', loading: 'Loading…', waiting: 'Waiting…' };

/** The status line's text: a failed Overpass request is about piste data, a failed terrain job about map data. */
export function statusText(pistes, terrain) {
  const status = resortStatus(pistes, terrain);
  if (status !== 'error') return STATUS_TEXT[status];
  return pistes?.status === 'error' ? PISTES_FAILED : MAP_FAILED;
}

/** Where focus goes when a status row updates: 'row' when the focused Retry button is being removed, 'button'
 *  when the row itself has focus and Retry is back, otherwise null (never take focus from anywhere else). */
export function focusTarget({ buttonHadFocus, rowHasFocus, hasButtonNow }) {
  if (buttonHadFocus && !hasButtonNow) return 'row';
  if (rowHasFocus && hasButtonNow) return 'button';
  return null;
}

/** The note under the search box: NO_RESULTS when a query with letters or digits matched nothing. */
export const resultsNote = (query, results) => (/[\p{L}\p{N}]/u.test(query ?? '') && !results.length ? NO_RESULTS : '');

/** The download notes for the file being made (all panels and the overview, or panel `only`): what was still
 *  queued or loading, then what failed; empty when complete. pistes / terrain / ridges (optional):
 *  Map<resort id | panel or overview key, { status }>. */
export function downloadNotes({ plan, pistes, terrain, ridges, only }) {
  const panels = only === undefined ? plan.panels : [plan.panels[only]];
  const keys = [...panels.map(p => p.key), ...(only === undefined && plan.overview ? [plan.overview.key] : [])];
  const jobs = [...panels.flatMap(p => p.entries.map(e => pistes.get(e.id))), ...keys.map(k => terrain.get(k)),
    ...(ridges ? panels.map(p => ridges.get(p.key)) : [])];
  const loading = jobs.some(s => !s || s.status === 'queued' || s.status === 'loading');
  const failed = jobs.some(s => s?.status === 'error');
  return [...(loading ? [LOADING_NOTE] : []), ...(failed ? [FAILED_NOTE] : [])];
}

// ---- browser -------------------------------------------------------------------------------------------
const FONT_FILES = {
  plex: '/fonts/ibm-plex-sans-latin-wght-normal.woff2',
  plexExt: '/fonts/ibm-plex-sans-latin-ext-wght-normal.woff2',
  fondamento: '/fonts/fondamento-latin-400-normal.woff2',
};

function base64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

// Terrarium tile at -100 m: the land outline treats missing low-zoom tiles as sea.
let seaTile;
const sea = () => {
  if (!seaTile) {
    seaTile = new Uint8ClampedArray(256 * 256 * 4);
    for (let k = 0; k < seaTile.length; k += 4) seaTile.set([127, 156, 0, 255], k);
  }
  return seaTile;
};

// Sizes the composed SVG's root to the PNG so the browser rasterises the vectors at full resolution.
const sizedSvg = (svg, w, h) => svg.replace(/^(<svg[^>]*?) width="[^"]*" height="[^"]*"/, `$1 width="${w}" height="${h}"`);

export function start(doc = document) {
  const $ = id => doc.getElementById(id);
  const ui = {
    search: $('resort-search'), results: $('resort-results'), none: $('resort-none'), note: $('pick-note'), picks: $('picks'),
    title: $('poster-title'), preview: $('poster-preview'), empty: $('preview-empty'), status: $('resort-status'),
    download: $('download'), panelField: $('download-panel-field'), panel: $('download-panel'),
    downloadNote: $('download-note'), phoneNote: $('phone-note'), fontNote: $('font-note'),
  };
  const params = new URLSearchParams(location.search);
  const host = location.hostname;
  let override = devEndpoints(host, params.get('endpoints')) ?? devEndpoints(host, [params.get('endpoint')]);
  const dev = {
    get endpoints() { return override; },
    set endpoints(v) { override = devEndpoints(host, v); },
    get endpoint() { return override?.[0] ?? null; },
    set endpoint(v) { override = devEndpoints(host, [v]); },
  };
  if (LOCAL_HOSTS.has(host)) window.__skiPoster = dev;

  const state = {
    index: [], picks: [], plan: planPoster([]), titleEdited: false, query: '', results: [], active: -1, busy: false,
    pistes: new Map(),    // resort id → { status: 'queued' | 'loading' | 'ok' | 'error', data?, abort? }
    terrain: new Map(),   // panel / overview key → { status, svg? }
  };
  const memo = new Map();

  // ---- work queues: one Overpass request and one terrain panel at a time ----
  const pistesQueue = [], terrainQueue = [];
  let pistesBusy = false, terrainBusy = false;
  const isPicked = id => state.picks.some(p => p.id === id);
  const neededKeys = () => new Set([...state.plan.panels.map(p => p.key), ...(state.plan.overview ? [state.plan.overview.key] : [])]);

  let preferredEndpoint = null; // the server that last answered: tried first next time
  async function loadPistes(entry, signal) {
    const [w, s, e, n] = entry.box;
    const query = pisteQuery({ w, e, s, n });
    const endpoints = dev.endpoints;
    // overpass() treats a "runtime error" remark (partial data) as a failed attempt, so it is never cached
    const ask = () => overpass(query, {
      endpoints: rotateTo(endpoints ?? ENDPOINTS, preferredEndpoint), signal, onAnswer: url => { preferredEndpoint = url; },
    });
    if (endpoints) return parsePistes(await ask());
    const res = await cached(`overpass:${entry.id}`,
      async () => new Response(JSON.stringify(await ask()), { headers: { 'content-type': 'application/json' } }),
      { maxAgeMs: PISTE_MAX_AGE_MS });
    return parsePistes(await res.json());
  }

  async function pumpPistes() {
    if (pistesBusy) return;
    pistesBusy = true;
    try {
      while (pistesQueue.length) {
        const entry = pistesQueue.shift(), job = state.pistes.get(entry.id);
        if (!job || job.status !== 'queued') continue;
        if (!isPicked(entry.id)) { state.pistes.delete(entry.id); continue; }
        const ctl = new AbortController();
        Object.assign(job, { status: 'loading', abort: () => ctl.abort() });
        renderStatus();
        try {
          const data = await loadPistes(entry, ctl.signal);
          if (state.pistes.get(entry.id) === job) Object.assign(job, { status: 'ok', data });
        } catch (e) {
          // a removed pick: its job is already gone, nothing to report
          if (!ctl.signal.aborted) console.warn(`ski poster: pistes for ${entry.name}:`, e);
          if (state.pistes.get(entry.id) === job && !ctl.signal.aborted) job.status = 'error';
        } finally { delete job.abort; }
        renderStatus();
        schedulePreview();
      }
    } finally { pistesBusy = false; }
  }

  const terrainJobs = workerClient(() => new Worker(new URL('./worker.mjs', import.meta.url), { type: 'module' }));

  async function drawTerrain(job) {
    const tiles = await fetchTiles(tilesFor(job.frame, job.zoom));
    if (job.mode === 'outline') {
      const grid = elevationGrid(job.frame, (tx, ty) => tiles.get(`${job.zoom}/${tx}/${ty}`) ?? sea(), job.zoom,
        { mPerUnit: job.mPerUnit, refLat: job.refLat });
      return outlineSvg(grid);
    }
    // The Map is not used again, so its buffers can be transferred (detached) rather than copied.
    const list = [...tiles].map(([k, a]) => [k, a.buffer]);
    const terrain = job.mode === 'terrain'
      ? { step: job.step, phoneStep: PHONE_CONTOUR.overview, exaggerate: 6, shadeOpacity: 0.1, fade: OVERVIEW_FADE }
      : { step: job.step, phoneStep: PHONE_CONTOUR.panel, fade: PANEL_FADE };
    const r = await terrainJobs.run({ frame: job.frame, mPerUnit: job.mPerUnit, refLat: job.refLat, zoom: job.zoom, terrain, tiles: list },
      list.map(([, b]) => b));
    return r.terrainSvg;
  }

  async function pumpTerrain() {
    if (terrainBusy) return;
    terrainBusy = true;
    try {
      while (terrainQueue.length) {
        const spec = terrainQueue.shift(), job = state.terrain.get(spec.key);
        if (!job || job.status !== 'queued') continue;
        if (!neededKeys().has(spec.key)) { state.terrain.delete(spec.key); continue; }
        job.status = 'loading';
        renderStatus();
        try {
          const svg = await drawTerrain(spec);
          if (state.terrain.get(spec.key) === job) Object.assign(job, { status: 'ok', svg });
        } catch (e) {
          console.warn(`ski poster: terrain ${spec.key}:`, e);
          if (state.terrain.get(spec.key) === job) job.status = 'error';
        }
        renderStatus();
        schedulePreview();
      }
    } finally { terrainBusy = false; }
  }

  // Queues whatever the current plan lacks; drops finished data nobody needs any more. An in-flight Overpass
  // request for a removed pick is aborted and dropped at once (re-adding the pick queues a new one); in-flight
  // terrain work finishes (or times out) and is discarded by the identity check above.
  function ensureWork() {
    const keys = neededKeys();
    for (const [k, t] of state.terrain) if (!keys.has(k) && (t.status === 'ok' || t.status === 'error')) state.terrain.delete(k);
    for (const [id, p] of state.pistes) {
      if (isPicked(id) || p.status === 'queued') continue;   // the queue drops unpicked queued jobs itself
      p.abort?.();
      state.pistes.delete(id);
    }
    for (const entry of state.picks) if (!state.pistes.has(entry.id)) {
      state.pistes.set(entry.id, { status: 'queued' });
      pistesQueue.push(entry);
    }
    const specs = [...state.plan.panels.map(p => ({ ...p, mode: 'panel' })), ...(state.plan.overview ? [state.plan.overview] : [])];
    for (const spec of specs) if (!state.terrain.has(spec.key)) {
      state.terrain.set(spec.key, { status: 'queued' });
      terrainQueue.push(spec);
    }
    pumpPistes();
    pumpTerrain();
  }

  const okMap = (m, pick) => new Map([...m].filter(([, v]) => v.status === 'ok').map(([k, v]) => [k, pick(v)]));
  const data = () => ({ plan: state.plan, terrain: okMap(state.terrain, v => v.svg), pistes: okMap(state.pistes, v => v.data), memo });
  const currentTitle = () => (state.titleEdited ? ui.title.value.trim() : defaultTitle(state.picks));

  // ---- preview ----
  let previewTimer = 0;
  function schedulePreview(delay = 150) {
    clearTimeout(previewTimer);
    previewTimer = setTimeout(renderPreview, delay);
  }
  function renderPreview() {
    const has = state.picks.length > 0;
    ui.empty.hidden = has;
    // compose escapes every name, so the markup is safe to insert
    ui.preview.innerHTML = has ? previewSvg({ ...data(), title: currentTitle() }) : '';
  }

  // ---- status lines: one per resort, plus the overview ----
  // Rows are kept by key and updated in place, so a Retry button that stays keeps keyboard focus.
  const rows = new Map();
  function row(key, label) {
    let r = rows.get(key);
    if (!r) {
      const li = doc.createElement('li');
      li.tabIndex = -1;   // focus lands here when a focused Retry button goes away
      const name = doc.createElement('span');
      name.className = 'who';
      const text = doc.createElement('span');
      // the live region announces the changed state, so it carries the resort's name (visually hidden)
      const sr = doc.createElement('span');
      sr.className = 'sr';
      const msg = doc.createTextNode('');
      text.append(sr, msg);
      li.append(name, text);
      r = { li, name, text, sr, msg, button: null, run: null };
      rows.set(key, r);
    }
    if (r.name.textContent !== label) r.name.textContent = label;
    if (r.sr.textContent !== `${label}: `) r.sr.textContent = `${label}: `;
    return r;
  }
  function updateRow(key, label, status, onRetry) {
    const r = row(key, label);
    const buttonHadFocus = !!r.button && doc.activeElement === r.button;
    const rowHasFocus = doc.activeElement === r.li;
    const className = `state ${status}`;
    const text = status === 'error' ? (onRetry.text ?? PISTES_FAILED) : STATUS_TEXT[status];
    if (r.text.className !== className) r.text.className = className;
    if (r.msg.nodeValue !== text) r.msg.nodeValue = text;
    r.run = onRetry.run;
    if (status === 'error') {
      if (!r.button) {
        const b = doc.createElement('button');
        b.type = 'button';
        b.className = 'retry';
        b.textContent = 'Retry';
        b.addEventListener('click', () => r.run());
        r.button = b;
        r.li.append(b);
      }
      r.button.setAttribute('aria-label', `Retry ${label}`);
    } else if (r.button) {
      r.button.remove();
      r.button = null;
    }
    const target = focusTarget({ buttonHadFocus, rowHasFocus, hasButtonNow: !!r.button });
    if (target === 'row') r.li.focus();
    else if (target === 'button') r.button.focus();
    return r.li;
  }
  const failed = s => s?.status === 'error';
  function renderStatus() {
    const items = [], seen = new Set();
    const add = (key, ...args) => { seen.add(key); items.push(updateRow(key, ...args)); };
    for (const panel of state.plan.panels) {
      const t = state.terrain.get(panel.key);
      for (const entry of panel.entries) {
        const p = state.pistes.get(entry.id);
        // a panel's terrain failure shows on each of its resorts, with the same note and retry
        add(`${panel.key}|${entry.id}`, `${panel.numeral} · ${entry.name}`, resortStatus(p, t), {
          text: statusText(p, t),
          run: () => {
            if (failed(state.pistes.get(entry.id))) state.pistes.delete(entry.id);
            if (failed(state.terrain.get(panel.key))) state.terrain.delete(panel.key);
            ensureWork();
            renderStatus();
          },
        });
      }
    }
    const ov = state.plan.overview;
    if (ov) {
      const t = state.terrain.get(ov.key);
      const status = failed(t) ? 'error' : t?.status === 'ok' ? 'done' : t?.status === 'queued' ? 'waiting' : 'loading';
      add(`overview:${ov.key}`, 'Overview', status, {
        text: 'Overview map unavailable, try again',
        run: () => { if (failed(state.terrain.get(ov.key))) state.terrain.delete(ov.key); ensureWork(); renderStatus(); },
      });
    }
    for (const k of rows.keys()) if (!seen.has(k)) rows.delete(k);
    // replaceChildren moves existing nodes without re-creating them, but a focused node keeps focus only if it
    // stays attached; only touch the list when the row order or membership changed
    const now = [...ui.status.children];
    if (now.length !== items.length || items.some((li, i) => li !== now[i])) ui.status.replaceChildren(...items);
  }

  // ---- picks, chips, title, downloads ----
  function picksChanged() {
    state.plan = planPoster(state.picks);
    if (!state.picks.length) state.titleEdited = false;
    ui.title.placeholder = defaultTitle(state.picks) || 'Pick a resort first';
    if (!state.titleEdited) ui.title.value = defaultTitle(state.picks);
    ui.title.disabled = !state.picks.length;
    renderChips();
    renderDownloads();
    ensureWork();
    renderStatus();
    schedulePreview(0);
  }

  function renderChips() {
    ui.picks.replaceChildren(...state.picks.map(entry => {
      const li = doc.createElement('li');
      const name = doc.createElement('span');
      name.textContent = entry.name;
      const x = doc.createElement('button');
      x.type = 'button';
      x.textContent = '×';
      x.setAttribute('aria-label', `Remove ${entry.name}`);
      x.addEventListener('click', () => {
        state.picks = state.picks.filter(p => p.id !== entry.id);
        ui.note.textContent = '';
        picksChanged();
        // keyboard and mouse users carry on searching; on touch screens focusing would pop the keyboard up
        if (!matchMedia('(pointer: coarse)').matches) ui.search.focus();
      });
      li.append(name, x);
      return li;
    }));
  }

  function renderDownloads() {
    const kept = ui.panel.value;
    // values are panel keys, so a kept choice still names the same map after the picks change
    const options = [['all', 'All'], ...state.plan.panels.map(p => [p.key, `${p.numeral} · ${p.name}`])];
    ui.panel.replaceChildren(...options.map(([value, label]) => {
      const o = doc.createElement('option');
      o.value = value;
      o.textContent = label;
      return o;
    }));
    ui.panel.value = options.some(([v]) => v === kept) ? kept : 'all';
    ui.panelField.hidden = doc.querySelector('input[name="dl-kind"]:checked')?.value !== 'maps';
    // Illustrator and Inkscape ignore the embedded @font-face data, so SVG downloads say which fonts to install
    ui.fontNote.hidden = doc.querySelector('input[name="dl-format"]:checked')?.value === 'png';
    ui.download.disabled = !state.picks.length || state.busy;
  }

  function pick(entry) {
    const { picks, note } = addPick(state.picks, entry);
    ui.note.textContent = note ?? '';
    if (picks === state.picks) return;
    state.picks = picks;
    ui.search.value = '';
    state.query = '';
    state.results = [];
    renderResults();
    picksChanged();
  }

  // ---- search: a combobox with a keyboard-navigable list ----
  function renderResults(scroll = false) {
    ui.results.replaceChildren(...state.results.map((r, i) => {
      const li = doc.createElement('li');
      li.id = `resort-option-${i}`;
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', String(i === state.active));
      const picked = isPicked(r.id);
      if (picked) li.setAttribute('aria-disabled', 'true');
      const name = doc.createElement('span');
      name.className = 'name';
      name.textContent = r.name;
      const where = doc.createElement('span');
      where.className = 'where';
      where.textContent = [r.locality ?? r.region, r.country].filter(Boolean).join(', ') + (picked ? ' · added' : '');
      li.append(name, where);
      li.addEventListener('click', () => pick(r));
      return li;
    }));
    const open = state.results.length > 0;
    ui.results.hidden = !open;
    ui.none.textContent = resultsNote(state.query, state.results);   // a live region: read out when it changes
    ui.search.setAttribute('aria-expanded', String(open));
    if (state.active >= 0 && open) {
      ui.search.setAttribute('aria-activedescendant', `resort-option-${state.active}`);
      if (scroll) ui.results.children[state.active]?.scrollIntoView({ block: 'nearest' });
    } else ui.search.removeAttribute('aria-activedescendant');
  }

  ui.search.addEventListener('input', () => {
    state.query = ui.search.value;
    state.results = searchResorts(state.index, state.query);
    state.active = state.results.length ? 0 : -1;
    renderResults();
  });
  ui.search.addEventListener('keydown', e => {
    const n = state.results.length;
    if (e.key === 'ArrowDown' && n) { state.active = (state.active + 1) % n; renderResults(true); e.preventDefault(); }
    else if (e.key === 'ArrowUp' && n) { state.active = (state.active - 1 + n) % n; renderResults(true); e.preventDefault(); }
    else if (e.key === 'Enter') { e.preventDefault(); if (state.active >= 0 && n) pick(state.results[state.active]); }
    else if (e.key === 'Escape') {
      if (n || state.query) { state.query = ''; state.results = []; state.active = -1; renderResults(); } else ui.search.value = '';
    }
  });
  ui.results.addEventListener('mousedown', e => e.preventDefault());   // keep focus in the search box
  ui.search.addEventListener('blur', () => setTimeout(() => {
    if (doc.activeElement === ui.search) return;
    state.query = '';
    state.results = [];
    state.active = -1;
    renderResults();
  }, 150));

  ui.title.addEventListener('input', () => {
    state.titleEdited = ui.title.value.trim() !== '';
    schedulePreview(300);
  });

  for (const r of doc.querySelectorAll('input[name="dl-kind"], input[name="dl-format"]')) r.addEventListener('change', renderDownloads);

  // ---- downloads ----
  let fontsPromise = null;
  const loadFonts = () => (fontsPromise ??= Promise.all(Object.entries(FONT_FILES).map(async ([k, url]) => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    return [k, base64(new Uint8Array(await res.arrayBuffer()))];
  })).then(Object.fromEntries, e => { fontsPromise = null; throw e; }));

  function save(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = doc.createElement('a');
    a.href = url;
    a.download = name;
    doc.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  ui.download.addEventListener('click', async () => {
    if (!state.picks.length || state.busy) return;
    state.busy = true;
    renderDownloads();
    ui.downloadNote.textContent = 'Preparing…';
    try {
      const kind = doc.querySelector('input[name="dl-kind"]:checked')?.value === 'maps' ? 'maps' : 'poster';
      const format = doc.querySelector('input[name="dl-format"]:checked')?.value === 'png' ? 'png' : 'svg';
      const fonts = await loadFonts();
      const d = data();   // one snapshot after the wait: plan, data and the chosen panel agree
      const i = d.plan.panels.findIndex(p => p.key === ui.panel.value);
      const only = kind === 'maps' && i >= 0 ? i : undefined;
      const svg = posterSvg({ ...d, title: currentTitle(), fonts, kind, only });
      // the same moment as the snapshot: whatever had not arrived is not in the file
      const notes = downloadNotes({ plan: d.plan, pistes: state.pistes, terrain: state.terrain, ridges: state.ridges, only });
      const name = kind === 'poster' ? 'ski-poster' : only === undefined ? 'ski-maps' : `ski-map-${d.plan.panels[only].numeral}`;
      if (format === 'svg') save(new Blob([svg], { type: 'image/svg+xml' }), `${name}.svg`);
      else {
        const { width, height } = pngSizeFor(svg, maxPixels());
        save(await rasterise(sizedSvg(svg, width, height), width, height), `${name}.png`);
      }
      ui.downloadNote.textContent = notes.join(' ');
    } catch (e) {
      console.error('ski poster: download', e);
      ui.downloadNote.textContent = 'The download could not be made, try again.';
    } finally {
      state.busy = false;
      renderDownloads();
    }
  });

  ui.phoneNote.hidden = maxPixels() >= PNG.w * PNG.h;

  // ---- the resort index ----
  picksChanged();
  fetch('/ski/make/resorts.json')
    .then(res => { if (!res.ok) throw new Error(`HTTP ${res.status}`); return res.json(); })
    .then(json => {
      state.index = json.resorts;
      ui.search.disabled = false;
      ui.search.placeholder = 'Zermatt, Niseko, Les Trois Vallées…';
    })
    .catch(e => {
      console.error('ski poster: resort index', e);
      ui.search.placeholder = 'Resort list unavailable';
      ui.note.textContent = 'The resort list could not be loaded. Reload the page to try again.';
    });
}
