// The /ski/make/ page: search resorts, pick up to nine, preview the poster, download it as PDF, JPG or SVG.
//
// Pure half (exported, tested in Node): picks, the panel plan, composing the poster or the maps from
// whatever terrain and piste data has arrived. Browser half (`start`, browser globals only inside
// functions): the resort index, two serial work queues and the DOM.
//
// Work per pick: pistes come from Overpass, one request at a time across all picks (cached per resort as
// `overpass:<id>`); terrain is drawn per panel frame in the module worker (tiles fetched on the main
// thread), also one panel at a time. Each panel's ridge print (ridgeWork) waits for that panel's pistes and
// runs in a second worker, one print at a time, so it never holds up pistes or terrain. Each result is stored under its own key (resort id or panel frame),
// and a result only lands if its state object is still the current one, so a late answer for a removed
// or retried pick never overwrites newer data. The preview recomposes (debounced) whenever picks, title
// or data change. A failure affects only its panel: the poster composes without it.
//
// The visitor's own days (dayList.mjs) are read from dropped GPX, FIT and Garmin CSV files, here in the browser only:
// no request carries a track point, piste and terrain requests use the resorts' boxes. The picks follow from the
// resorts picked by hand, the chips removed and the days (mergePicks); each panel draws the days skied at its resorts.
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
import { searchResorts, largestResorts } from '../search.mjs';
import { overpass, ENDPOINTS } from '../overpass.mjs';
import { pisteQuery, parsePistes, pisteLineSets } from '../pistes.mjs';
import { groupPicks, posterStats, panelScale, posterFrame } from '../poster.mjs';
import { reliefFrame, tilesFor } from '../terrain.mjs';
import { makeProjection } from '../project.mjs';
import { toPathD } from '../paths.mjs';
import { linesSvg } from '../lines.mjs';
import { pickPeaks } from '../labels.mjs';
import { layoutPoster, layoutMaps } from '../layout.mjs';
import { composePoster, composeMaps, splitHeight, written } from '../compose.mjs';
import { PANEL_FADE, PHONE_CONTOUR } from '../style.mjs';
import { chooseSummit, boxZoom, seedFor } from '../ridge.mjs';
import { autoPicks } from '../match.mjs';
import { cached } from './cache.mjs';
import { droppedFiles } from './files.mjs';
import { seasonOf } from '../days.mjs';
import { dayList, orderDayPicks } from './dayList.mjs';
import { enableDayDrag } from './dayDrag.mjs';
import { textEditor } from './textEdit.mjs';
import { fetchTiles } from './tiles.mjs';
import { ridgeTiles, ridgeWidth } from './ridgeJob.mjs';
import { pngSize, maxPixels, rasterise } from './raster.mjs';
import { printDpi, pageFor, formatsFor, sharpnessLine, fileSuffix } from '../paper.mjs';
import { pdfFromJpeg } from '../pdf.mjs';
import { clipToFrame, trackLineSets, panelNumbers, numbersLine, amounts } from '../tracks.mjs';
import { jpegBytes, svgBytes, sizeHint } from '../sizes.mjs';

export const MAX_PICKS = 9;
export const LIMIT_NOTE = 'Up to nine resorts';
export const PISTES_FAILED = 'Piste data unavailable, try again';
export const MAP_FAILED = 'Map data unavailable, try again';
export const RIDGE_FAILED = 'Mountain view unavailable, try again';
export const NO_RESULTS = 'No resorts found';
export const LOADING_NOTE = 'Some maps were still loading, so they are missing from this file.';
export const FAILED_NOTE = 'Some maps could not be drawn, so they are missing from this file.';
export const INDEX_FAILED = 'The resort list could not be loaded. Reload the page to try again.';
export const SHARP_NOTE = 'Some mountains are at screen resolution.';
export const WORKER_TIMEOUT_MS = 90_000;           // a worker job with no answer fails after this
const PISTE_MAX_AGE_MS = 30 * 864e5;                // Overpass answers are refetched after 30 days
const PNG = { w: 4961, h: 7016 };   // the poster page: A2 at 300 dpi
const PNG_LONG = PNG.h;              // every image's long side; a single map's page has its own proportions

// ---- picks ---------------------------------------------------------------------------------------------
/** Adds a pick unless it is already there; a tenth is refused with LIMIT_NOTE. */
export function addPick(picks, entry) {
  if (picks.some(p => p.id === entry.id)) return { picks };
  if (picks.length >= MAX_PICKS) return { picks, note: LIMIT_NOTE };
  return { picks: [...picks, entry] };
}

/** The picks once the visitor's days are counted: those shown that are still wanted, in their order, then new ones
 *  picked by hand, then the resorts the days add. manual / dismissed: Set<id> of resorts picked by hand and of chips removed; days: { date, resorts }[]; byId:
 *  Map<id, resort>. → { picks, left (resorts there was no place for), dismissed (only those that still have days, so a
 *  resort removed before any day was dropped there can still come with one) }. */
export function mergePicks({ picks, manual, dismissed, days, byId }) {
  const skied = new Set(days.flatMap(d => d.resorts)), kept = new Set([...dismissed].filter(id => skied.has(id)));
  const { add, left } = autoPicks({ days, manualIds: [...manual], dismissedIds: [...kept], max: MAX_PICKS });
  const wanted = new Set([...manual, ...add]), shown = picks.filter(p => wanted.has(p.id)), have = new Set(shown.map(p => p.id));
  const entries = ids => ids.map(id => byId.get(id)).filter(Boolean);
  return { picks: [...shown, ...entries([...wanted].filter(id => !have.has(id)))], left: entries(left), dismissed: kept };
}

/** The resort menu of a Garmin CSV's row (dayList) and what it still needs: options are the resorts on the poster and
 *  its own, should that chip be gone; the only one is chosen. */
export function csvChoices(row, picks) {
  const own = row.resortIds[0], options = picks.map(p => p.id);
  if (own && !options.includes(own)) options.push(own);
  const chosen = own ?? (options.length === 1 ? options[0] : '');
  const missing = [!row.date && 'date', !chosen && 'resort'].filter(Boolean);
  return { options, chosen, needs: missing.length ? `needs its ${missing.join(' and ')}` : '' };
}

// The visitor's own wording: texts is a Map<key, text>, where an empty text leaves the poster's own.
//   name:<resort id>  a resort's name: the caption of its map, and by default its label there and in the title
//   name:<panel key>  the caption of a map several resorts share
//   numeral:<panel key>   under the mountain and by the map      sub:<panel key>    the line under the caption
//   dot:<resort id>       the label on the map                   summit:<panel key> the mountain in the band
//   peak:<panel key>:…    a mountain on the map                  scale:<panel key>  the scale's label
//   stats, legend:<label>, day:<panel key> for a resort's personal figures
// Title and byline have their own fields and stay in sync with the preview.

/** The picks under the names the visitor wrote; an empty one leaves the resort's own. */
export const renamed = (picks, texts) => picks.map(p => ({ ...p, name: written(texts, `name:${p.id}`) || p.name }));

// A resort can have a long list of linked villages as its name. Leave that to the map.
function atlasPlace(picks) {
  const [first] = picks;
  if (picks.length === 1 && first.name.length <= 30) return first.name;
  const countries = [...new Set(picks.map(p => p.country))].sort();
  if (countries.length === 1 && first.region && picks.every(p => p.region === first.region)) return first.region;
  if (countries.length <= 2 && countries.every(Boolean)) return countries.join(' & ');
  return 'Ski Atlas';
}

export function defaultTitle(picks, page, days = []) {
  if (!picks.length || (page?.design !== 'atlas' && page?.id !== 'phone')) return picks.map(p => p.name).join(' · ');
  const selected = days.filter(d => picks.some(p => d.resorts.includes(p.id)));
  if (page.design !== 'atlas') return selected.length ? 'My Ski Season' : 'Ski Atlas';
  const place = atlasPlace(picks);
  const dates = selected.map(d => d.date).filter(Boolean).sort();
  if (!dates.length) return place;
  // Southern and mixed trips use calendar years, as do collections spanning several winters.
  const first = dates[0], last = dates.at(-1);
  const from = first.slice(0, 4), to = last.slice(0, 4);
  const winter = picks.every(p => p.at?.[1] > 0) && seasonOf(first) === seasonOf(last);
  const period = winter ? seasonOf(first) : from === to ? from : `${from}–${to}`;
  return `${place} · ${period}`;
}

export function toRoman(n) {
  let s = '';
  for (const [v, r] of [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]) for (; n >= v; n -= v) s += r;
  return s;
}

// ---- plan: panels, sized exactly as renderMap / elevationGrid size them, and the ridge band ----------------
const projFor = m => makeProjection({ lat: m.frame.n, lon: m.frame.w }, m.mPerUnit, m.refLat);

/** Map size in units for a frame, as elevationGrid computes it (so w × h equal the worker's). */
export function sizeFor(frame, mPerUnit, refLat) {
  const [W, H] = makeProjection({ lat: frame.n, lon: frame.w }, mPerUnit, refLat).toXY(frame.e, frame.s);
  return { w: Math.ceil(W), h: Math.ceil(H) };
}

const frameKey = f => `${f.w},${f.s},${f.e},${f.n}`;

/** Picks → numbered panels (overlapping picks share one), the ridge band (one print per panel; none without
 *  panels) and the statistics. The old two-argument form accepts a Map of custom texts. */
export function planPoster(picks, days = [], texts) {
  if (days instanceof Map) { texts = days; days = []; }
  const panels = groupPicks(picks).map((g, i) => {
    // Only the local drawing is cropped. Requests, the ridge and the chosen
    // download keep the public resort box even when the visible days change.
    const frame = posterFrame(g, days), refLat = frame.n;
    const { mPerUnit, step } = panelScale(frame);
    const { zoom } = panelScale(g.box);
    const key = `panel:${frameKey(g.box)}`, nameKey = `name:${g.entries.length === 1 ? g.entries[0].id : key}`;
    return {
      key, nameKey, entries: g.entries, box: g.box, frame, mPerUnit, zoom, step, refLat,
      hasDays: daysOn(g, days).length > 0,
      ...sizeFor(frame, mPerUnit, refLat),
      numeral: written(texts, `numeral:${key}`) || toRoman(i + 1),
      name: (g.entries.length > 1 && written(texts, nameKey)) || g.entries.map(e => e.name).join(' · '),
      country: [...new Set(g.entries.map(e => e.country).filter(Boolean))].join(' · '),
    };
  });
  return { picks, panels, ...(panels.length ? { band: { count: panels.length } } : {}), stats: picks.length ? posterStats(picks) : null };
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

/** The piste and lift layers of a panel, drawn exactly as renderMap draws its lineSets; with days (as posterSvg
 *  takes them), the pistes in grey under their runs and lifts, cut to the panel's frame. */
export function panelLines(panel, parsedList, days = []) {
  return panelDrawing(panel, parsedList, days).linesSvg;
}

function panelDrawing(panel, parsedList, days) {
  const proj = projFor(panel), xy = p => proj.toXY(p.lon, p.lat);
  const merged = parsedList.length ? mergeParsed(parsedList) : { pistes: [], lifts: [] };
  // day by day, so the points of a whole season are never all unpacked at once
  function* inFrame(key) { for (const d of days) yield* clipToFrame(d.drawn[key], panel.frame); }
  const sets = days.length
    ? trackLineSets({ ...merged, runs: inFrame('runs'), rides: inFrame('lifts'), dayCount: days.length })
    : pisteLineSets(merged);
  // Keep the bounds of the visible runs and rides for the small phone maps.
  // Collect them on the existing projection pass, before path simplification.
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  function trackXY(p) {
    const point = xy(p), [x, y] = point;
    left = Math.min(left, x); right = Math.max(right, x);
    top = Math.min(top, y); bottom = Math.max(bottom, y);
    return point;
  }
  const layers = sets.map(({ lines, minStep, ...style }) => {
    const project = style.name === 'runs' || style.name === 'rides' ? trackXY : xy;
    return { ...style, paths: Array.from(lines, l => toPathD(l.map(project), minStep)).filter(Boolean) };
  });
  // A shared map must also show its other, possibly untracked, resorts.
  const focus = Number.isFinite(left) && panel.entries.length === 1 ? { left, top, right, bottom } : undefined;
  return { linesSvg: linesSvg({ w: panel.w, h: panel.h, layers }), focus };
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
  const resorts = panel.entries.map(e => ({ kind: 'resort', key: `dot:${e.id}`, name: shortName(e.name), ...xy(e.at[0], e.at[1]) })).filter(inside);
  const candidates = (parsedList.length ? mergeParsed(parsedList).peaks : [])
    .map(p => ({ key: `peak:${panel.key}:${p.name}@${p.lon},${p.lat}`, name: p.name, alt: p.alt, ...xy(p.lon, p.lat) })).filter(inside);
  const peaks = pickPeaks(candidates, { w: panel.w, h: panel.h }, { max: 4, inset: 30 })
    .map(p => ({ kind: 'peak', key: p.key, name: p.name, alt: p.alt, x: p.x, y: p.y }));
  return [...resorts, ...peaks];
}

// A mark under the visitor's wording, if there is one.
function rewrittenMark(mark, texts) {
  const own = written(texts, mark.key);
  if (!own) return mark;
  return { ...mark, ...(mark.kind === 'peak' ? splitHeight(own) : { name: own }), written: true };
}

// A panel whose terrain has not arrived (or failed) is drawn on plain paper: pistes, lifts, dots and labels.
// Each piste result gets a serial, so the memo never serves lines drawn from an older result for the same resort.
const serials = new WeakMap();
let nextSerial = 1;
const serialOf = o => { if (!serials.has(o)) serials.set(o, nextSerial++); return serials.get(o); };

const blankSvg = (w, h) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"></svg>`;

// The days of a panel: those skied at one of its resorts.
const daysOn = (panel, days) => days.filter(d => panel.entries.some(e => d.resorts.includes(e.id)));

function composePanels(plan, terrain, pistes, memo, days, texts) {
  const used = new Map(), panelCountOf = day => plan.panels.filter(p => daysOn(p, [day]).length).length;
  const panels = plan.panels.map(p => {
    const own = daysOn(p, days);
    const parsed = p.entries.map(e => pistes.get(e.id)).filter(Boolean);
    const key = `${p.key}|${frameKey(p.frame)}|${JSON.stringify(p.entries.map(e => e.name))}|${p.entries.map(e => (pistes.has(e.id) ? `${e.id}#${serialOf(pistes.get(e.id))}` : `-${e.id}`)).join(',')}`
      + (own.length ? `|days:${own.map(d => `${d.id}/${panelCountOf(d)}`).join(',')}` : '');
    const drawn = memo?.get(key) ?? {
      ...panelDrawing(p, parsed, own.filter(d => d.drawn)), marks: panelMarks(p, parsed),
      totals: own.length ? panelNumbers(own, p, panelCountOf) : undefined,
    };
    used.set(key, drawn);
    return {
      key: p.key, nameKey: p.nameKey, numeral: p.numeral, name: p.name, country: p.country, w: p.w, h: p.h, mPerUnit: p.mPerUnit,
      terrainSvg: terrain.get(p.key) ?? blankSvg(p.w, p.h), tracked: own.some(d => d.drawn), ...drawn,
      marks: drawn.marks.map(m => rewrittenMark(m, texts)),   // after the memo, which keeps the poster's own
      numbers: drawn.totals && numbersLine(drawn.totals),
    };
  });
  if (memo) { memo.clear(); for (const [k, v] of used) memo.set(k, v); }
  return panels;
}

/**
 * The poster (kind 'poster') or the maps alone (kind 'maps', all panels or panel `only`) as one SVG.
 * terrain: Map<panel key, svg>; pistes: Map<resort id, parsePistes output>; both may be partial.
 * ridges (optional): Map<ridge key, { png, paper, name, alt, peakX }>, the prints drawn so far; the band gets one slot
 * per panel, a panel without a print keeps its numeral. memo (optional Map) keeps each panel's lines and marks
 * between calls. days: your days, prepareDay or compactDay output with id (one per content) and resorts
 * (resort ids); each is drawn on every panel with one of its resorts. A day with totals and no track (a Garmin CSV)
 * only adds to the numbers. texts: the visitor's wording by key (above); plan carries its names and numerals.
 * editable: mark the texts for the editor on the preview.
 */
export function posterSvg({ plan, terrain, pistes, ridges, title, byline, fonts, kind = 'poster', only, memo, page, days = [], texts, editable }) {
  if (!plan.panels.length) throw new Error('posterSvg: no resorts picked');
  const panels = composePanels(plan, terrain, pistes, memo, days, texts);
  const band = plan.panels.map(p => ({ key: p.key, numeral: p.numeral, ...ridges?.get(ridgeKey(p)) }));
  const noPrints = kind === 'poster' && (page?.id === 'phone' || page?.design === 'atlas') && !band.some(e => e.png);
  const layout = layoutFor(noPrints ? { ...plan, band: undefined } : plan, { kind, only, page });
  if (kind === 'maps') return composeMaps({ layout, band, panels, fonts, texts, editable });
  const tracked = panels.filter(p => p.tracked).length;
  const legend = !tracked ? 'pistes' : tracked === panels.length ? 'tracks' : 'mixed';
  // A single date can appear on several maps. Count it once, and only if still selected.
  const skiDays = (layout.phone || layout.design === 'atlas') && panels.every(p => p.totals)
    ? new Set(plan.panels.flatMap(p => daysOn(p, days).map(d => d.date))).size : undefined;
  return composePoster({ layout, title, byline, stats: plan.stats, band, panels, fonts, legend, skiDays, texts, editable });
}

/** The layout posterSvg draws into, from the plan's panel sizes alone. page: pageFor(...) or undefined (A2 portrait). */
export function layoutFor(plan, { kind = 'poster', only, page } = {}) {
  const panels = plan.panels.map(p => ({ w: p.w, h: p.h, hasDays: kind === 'poster' && p.hasDays }));
  return kind === 'maps' ? layoutMaps({ panels, band: plan.band, only, page }) : layoutPoster({ panels, band: plan.band, page });
}

/** Image pixels for a composed SVG: its page (the root viewBox) with the long side PNG_LONG, or with `page` (pageFor)
 *  the sheet's long side at 300 dpi, scaled down to the device's pixel budget. The poster page gives 4961 × 7016.
 *  With `page` the result also carries the dpi the sheet prints at; a screen page gives exactly its own pixels. */
export function pngSizeFor(svg, maxPixels, page) {
  if (page?.px) return { width: page.px.w, height: page.px.h };
  const [, , w, h] = svg.match(/^<svg[^>]*viewBox="([^"]+)"/)[1].split(/[\s,]+/).map(Number);
  const long = page ? Math.round(Math.max(page.mm.w, page.mm.h) / 25.4 * 300) : PNG_LONG;
  const k = long / Math.max(w, h);
  const size = pngSize(Math.round(w * k), Math.round(h * k), { maxPixels });
  return page ? { ...size, dpi: printDpi(Math.max(size.width, size.height), page) } : size;
}

/** The band's prints for a file: prints (the current ones, ridgeWork.prints()) with each sharp print (from
 *  ridgeWork.sharp, tagged `from`: the scale-2 ink it was engraved for) put in where that ink is still the current
 *  one; the label stays the current one. soft: some print that wanted a scale above 2 goes in at scale 2 (it landed
 *  or was redrawn while the others were sharpened, or its sharp draw failed). */
export function bandPrints({ scales, sharp, prints }) {
  let soft = false;
  const ridges = new Map([...prints].map(([k, v]) => {
    if ((scales.get(k) ?? 2) <= 2) return [k, v];
    const s = sharp.get(k);
    if (s?.from === v.png) return [k, { ...v, png: s.png, paper: s.paper, peakX: s.peakX }];
    soft = true;
    return [k, v];
  }));
  return { ridges, soft };
}

/** What one download is: read(), called once, gives the controls' values { kind, format, paper, orientation,
 *  panelKey }; later changes to the controls cannot reach a download already under way. */
export function downloadSpec(read, plan) {
  const v = read();
  const kind = v.kind === 'maps' ? 'maps' : 'poster';
  const page = pageFor(v.paper, v.orientation, v.design), formats = formatsFor(page);
  const format = formats.includes(v.format) ? v.format : formats[0];
  const i = plan.panels.findIndex(p => p.key === v.panelKey);
  return { kind, format, page, only: kind === 'maps' && i >= 0 ? i : undefined };
}

/** The SVG's root sized in millimetres (the sheet) or in the screen's pixels, so editors open it at its real size;
 *  the viewBox is kept. */
export function physicalSvg(svg, page) {
  const [w, h] = page.px ? [page.px.w, page.px.h] : [`${page.mm.w}mm`, `${page.mm.h}mm`];
  return svg.replace(/^(<svg[^>]*?) width="[^"]*" height="[^"]*"/, `$1 width="${w}" height="${h}"`);
}

const RIDGE_PX = 760;   // a print's width at engraving scale 1
/** The engraving scale (2..4) that gives a band slot `slotW` units wide at least min(200, fileDpi) dpi on `page`;
 *  a screen page keeps the preview's scale 2. */
export function ridgeScale(slotW, page, fileDpi) {
  if (page.px) return 2;
  const px = slotW * (page.mm.w / page.w) / 25.4 * Math.min(200, fileDpi);
  return Math.min(4, Math.max(2, Math.ceil(px / RIDGE_PX)));
}

/** Map<ridge key, scale> for the layout's band slots (in panel order); empty without a band. */
export function ridgeScales(plan, layout, page, fileDpi) {
  if (!layout.band) return new Map();
  return new Map(plan.panels.map((p, i) => [ridgeKey(p), ridgeScale(layout.band.slots[i].w, page, fileDpi)]));
}

/** The poster for the page: no embedded fonts (the page declares the same faces), so it stays light, and its texts
 *  marked for the editor. */
export function previewSvg(args) {
  return posterSvg({ ...args, editable: true, fonts: { plex: '', plexExt: '', fondamento: '' } }).replace(/<style>[\s\S]*?<\/style>/, '');
}

/** The preview uses page units. Only downloads depend on the physical size of the sheet. */
export function samePreviewLayout(a, b) {
  return a.w === b.w && a.h === b.h && a.design === b.design && (a.id === 'phone') === (b.id === 'phone');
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

/** The download notes for the file being made (all panels, or panel `only`): what was still queued or loading,
 *  then what failed; empty when complete. pistes / terrain / ridges (optional): Map<resort id | panel key | ridge
 *  key, { status }>. A single map (`only`) has no band, so its prints do not count. */
export function downloadNotes({ plan, pistes, terrain, ridges, only }) {
  const panels = only === undefined ? plan.panels : [plan.panels[only]];
  const jobs = [...panels.flatMap(p => p.entries.map(e => pistes.get(e.id))), ...panels.map(p => terrain.get(p.key)),
    ...(ridges && only === undefined ? panels.map(p => ridges.get(ridgeKey(p))) : [])];
  const loading = jobs.some(s => !s || s.status === 'queued' || s.status === 'loading');
  const failed = jobs.some(s => s?.status === 'error');
  return [...(loading ? [LOADING_NOTE] : []), ...(failed ? [FAILED_NOTE] : [])];
}

// ---- the ridge band: one engraved print per panel ------------------------------------------------------------
/** A panel's print is kept under this key: a panel whose frame is unchanged keeps its print across re-plans. */
export const ridgeKey = panel => `ridge:${panel.key}`;

/** Where a chosen view is drawn when no terrain is needed to find it: a hand-set view at its own summit (so the
 *  print is the Atlas's), a named peak at its own; null for rule 3 (a 'summit' worker job finds it). */
export function summitOf(choice) {
  if (choice.source === 'view') return { lat: choice.view.lat, lon: choice.view.lon };
  if (choice.source === 'peak') return { lat: choice.lat, lon: choice.lon };
  return null;
}

/** The Mountains row for the current panels: null (no panels), 'error' (a print failed), 'loading' (one in
 *  flight), 'done' (all drawn) or 'waiting'. */
export function mountainsStatus(plan, ridges) {
  if (!plan.panels.length) return null;
  const jobs = plan.panels.map(p => ridges.get(ridgeKey(p)));
  if (jobs.some(j => j?.status === 'error')) return 'error';
  if (jobs.some(j => j?.status === 'loading')) return 'loading';
  return jobs.every(j => j?.status === 'ok') ? 'done' : 'waiting';
}

// Two chooseSummit results that draw the same print: the same rule and the same point (rule 3 finds its own).
const sameSummit = (a, b) => a.source === b.source && JSON.stringify(summitOf(a)) === JSON.stringify(summitOf(b));

// A panel's piste results: settled once every pick's request has ended (ok or failed); the ok ones' peaks merged.
function panelPistes(panel, pistes) {
  const jobs = panel.entries.map(e => pistes.get(e.id));
  const ok = jobs.filter(j => j?.status === 'ok').map(j => j.data);
  return {
    settled: jobs.every(j => j?.status === 'ok' || j?.status === 'error'),
    failed: jobs.some(j => j?.status === 'error'), allOk: ok.length === jobs.length,
    peaks: ok.length ? mergeParsed(ok).peaks : [],
  };
}

// A data: URL's bytes as a Blob (for an object URL), and the print's object URLs (ink and paper) revoked.
function dataUrlBlob(url) {
  const [head, body] = url.split(',', 2);
  const bin = atob(body);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: head.slice(5).split(';')[0] });
}
const revoke = print => { for (const u of [print.href, print.paperHref]) if (u) URL.revokeObjectURL(u); };

// Tiles for a worker job: copies of the buffers (posting transfers them, which detaches the originals).
function tilePairs(tiles) {
  const list = [...tiles].map(([k, a]) => [k, a.slice().buffer]);
  return { list, transfer: list.map(([, b]) => b) };
}

// Rejects as soon as signal aborts; p's own later rejection is swallowed.
function abortable(p, signal) {
  p.catch(() => {});
  return new Promise((resolve, reject) => {
    const stop = () => reject(new Error('aborted'));
    if (signal.aborted) return stop();
    signal.addEventListener('abort', stop, { once: true });
    p.then(resolve, reject).finally(() => signal.removeEventListener('abort', stop));
  });
}

/**
 * The prints, one at a time, in panel order. A panel's print starts once its pistes have settled (ok or failed),
 * so it never holds up any panel's pistes or terrain (run is a worker of its own). Per panel: chooseSummit over the
 * merged peaks of its picks (none when the pistes failed: rule 3); the summit is the view's or peak's own point, or
 * for rule 3 a 'summit' job on the box tiles at boxZoom (null fails the print); then a 'ridge' job at scale 2
 * seeded by the panel key.
 *
 * plan() / pistes(): the app's current plan and piste jobs. fetchTiles(list) → Map<'z/x/y', bytes>;
 * run(msg, transfer) → the worker's answer (rejects with its error); cancel() stops the job run is waiting for.
 * onChange() after every state change. jobs: Map<ridge key, { status, print?, choice?, fallback? }>, where choice is
 * the chooseSummit result drawn and fallback marks one made while some of the panel's pistes had failed. Once they
 * all succeed the summit is chosen again: the same one (or rule 3 again) only takes the new name and height, in
 * place; a different one (say terrain → peak), or a print that had failed, is drawn again.
 *
 * A print is two PNGs: the ink (png) and the paper laid under it (paper, the silhouette in the paper colour), so a
 * nearer mountain hides the one behind it. Each print that lands also gets object URLs (href, paperHref) for the
 * page's preview, so a recompose does not carry megabytes of base64; both are revoked when the print is dropped or
 * replaced. Downloads keep the data URLs (png, paper): a saved SVG must be self-contained, and an SVG rasterised
 * as an image cannot load blob: URLs.
 *
 * sharp(scales) draws, for a download on large paper, a drawn print again at a higher engraving scale (same choice,
 * summit and seed), kept by key and scale until the print is replaced or dropped. Worker jobs from pump and sharp
 * never overlap: each waits its turn (exclusive) before it enters the worker.
 */
export function ridgeWork({ plan, pistes, fetchTiles, run, cancel, onChange, warn = () => {} }) {
  const jobs = new Map();
  const sharpCache = new Map();   // `${ridge key}@${scale}` → { png, paper, peakX, from } (data URLs; from: the scale-2 ink)
  let busy = false;
  let turn = Promise.resolve();
  const exclusive = fn => { const p = turn.then(fn, fn); turn = p.catch(() => {}); return p; };
  const dropSharp = key => { for (const k of sharpCache.keys()) if (k.startsWith(`${key}@`)) sharpCache.delete(k); };

  // One worker job: tiles fetched, then its turn in the worker; holder.inWorker is true only while it runs there, so
  // an abort cancels the worker only for its own job.
  async function work(holder, signal, msg, tiles) {
    const { list, transfer } = tilePairs(await abortable(fetchTiles(tiles), signal));
    return abortable(exclusive(async () => {
      if (signal.aborted) throw new DOMException('aborted', 'AbortError');
      holder.inWorker = true;
      try { return await run({ ...msg, tiles: list }, transfer); } finally { holder.inWorker = false; }
    }), signal);
  }

  async function draw(panel, job, signal) {
    const pp = panelPistes(panel, pistes());
    const choice = chooseSummit({ box: panel.box, peaks: pp.peaks });
    Object.assign(job, { choice, fallback: pp.failed });
    let summit = summitOf(choice);
    if (!summit) {
      const z = boxZoom(panel.box);
      summit = (await work(job, signal, { kind: 'summit', box: panel.box, z }, tilesFor(panel.box, z))).summit;
      if (!summit) throw new Error('no summit in the box');
    }
    const seed = seedFor(panel.key);
    const r = await work(job, signal, { kind: 'ridge', choice, summit, seed, scale: 2 }, ridgeTiles(summit, ridgeWidth(choice)));
    Object.assign(job, { summit, seed });
    return { png: r.png, paper: r.paper, name: r.name, alt: r.alt, elevation: r.elevation, peakX: r.peakX };
  }

  // A print made while some pistes had failed, once they all succeed: chooseSummit again over the merged peaks.
  // The same summit keeps its print and takes the new label in place; a different one, or a failed print, is queued
  // again (an old print stays on the poster until the new one lands). → whether a print's label changed.
  function requeue() {
    let relabelled = false;
    for (const p of plan().panels) {
      const k = ridgeKey(p), j = jobs.get(k), pp = panelPistes(p, pistes());
      if (!j?.fallback || (j.status !== 'ok' && j.status !== 'error') || !pp.allOk) continue;
      const choice = chooseSummit({ box: p.box, peaks: pp.peaks });
      // A failed print has nothing to relabel: it is drawn again, at the same summit or a new one.
      if (j.status === 'error' || !sameSummit(choice, j.choice)) { jobs.set(k, { status: 'queued', print: j.print }); continue; }
      Object.assign(j, { choice, fallback: false });
      if (j.status === 'ok') {
        j.print = { ...j.print, name: choice.name ?? null, alt: choice.alt ?? j.print.elevation };
        relabelled = true;
      }
    }
    return relabelled;
  }
  const next = () => plan().panels.find(p => jobs.get(ridgeKey(p))?.status === 'queued' && panelPistes(p, pistes()).settled);

  async function pump() {
    if (requeue()) onChange();
    if (busy) return;
    busy = true;
    try {
      for (let panel; (panel = next()); ) {
        const key = ridgeKey(panel), job = jobs.get(key), ctl = new AbortController();
        Object.assign(job, { status: 'loading', abort: () => { ctl.abort(); if (job.inWorker) cancel(); } });
        onChange();
        try {
          const print = await draw(panel, job, ctl.signal);
          if (jobs.get(key) === job) {
            if (job.print) revoke(job.print);   // a redraw replaces the print it carried
            dropSharp(key);
            const href = URL.createObjectURL(dataUrlBlob(print.png)), paperHref = URL.createObjectURL(dataUrlBlob(print.paper));
            Object.assign(job, { status: 'ok', print: { ...print, href, paperHref } });
          }
        } catch (e) {
          if (!ctl.signal.aborted) warn(key, e);
          if (jobs.get(key) === job && !ctl.signal.aborted) job.status = 'error';
        } finally { delete job.abort; }
        requeue();
        onChange();
      }
    } finally { busy = false; }
  }

  return {
    jobs,
    pump,
    /** Queues a print for each new panel; aborts and drops the prints of panels that are gone. */
    sync() {
      const keys = new Set(plan().panels.map(ridgeKey));
      for (const [k, j] of jobs) if (!keys.has(k)) { jobs.delete(k); j.abort?.(); j.sharpAbort?.(); dropSharp(k); if (j.print) revoke(j.print); }
      for (const k of keys) if (!jobs.has(k)) jobs.set(k, { status: 'queued' });
      pump();
    },
    /** Queues the failed prints again (only those). */
    retry() {
      for (const [k, j] of jobs) if (j.status === 'error') jobs.set(k, { status: 'queued', print: j.print });
      pump();
    },
    /** The prints drawn so far: Map<ridge key, { png, paper, name, alt, peakX }>; png (ink) and paper are the data
     *  URLs, or with { preview: true } the object URLs (for the page only). */
    prints: ({ preview = false } = {}) => new Map([...jobs].filter(([, j]) => j.print).map(([k, { print: p }]) =>
      [k, { png: preview ? p.href : p.png, paper: preview ? p.paperHref : p.paper, name: p.name, alt: p.alt, peakX: p.peakX }])),
    /** The prints for a download: scales Map<ridge key, 2..4>. A drawn print wanted above scale 2 is engraved again
     *  at that scale (or taken from the cache); one that fails keeps its scale-2 print (fellBack). A panel removed
     *  meanwhile is aborted and left out. → { prints: Map like prints(), fellBack }. */
    async sharp(scales, { signal } = {}) {
      const prints = this.prints();
      let fellBack = false;
      for (const [key, scale] of scales) {
        const job = jobs.get(key);
        if (!job || job.status !== 'ok' || !job.print || !job.summit || scale <= 2 || signal?.aborted) continue;
        const ck = `${key}@${scale}`, from = job.print.png;
        if (sharpCache.get(ck)?.from !== from) {
          const ctl = new AbortController(), holder = {};
          const stop = () => { ctl.abort(); if (holder.inWorker) cancel(); };
          job.sharpAbort = stop;
          signal?.addEventListener('abort', stop, { once: true });
          try {
            const r = await work(holder, ctl.signal, { kind: 'ridge', choice: job.choice, summit: job.summit, seed: job.seed, scale },
              ridgeTiles(job.summit, ridgeWidth(job.choice)));
            // a relabelled print keeps its ink, so the sharp one still fits; a redrawn one does not
            if (jobs.get(key) === job && job.print?.png === from) sharpCache.set(ck, { png: r.png, paper: r.paper, peakX: r.peakX, from });
          } catch (e) {
            if (!ctl.signal.aborted) { warn(key, e); fellBack = true; }
          } finally {
            if (job.sharpAbort === stop) delete job.sharpAbort;
            signal?.removeEventListener('abort', stop);
          }
        }
        if (jobs.get(key) !== job) { prints.delete(key); continue; }
        const p = sharpCache.get(ck);
        if (p && p.from === job.print?.png) prints.set(key, { ...prints.get(key), ...p });
      }
      for (const key of [...prints.keys()]) if (!jobs.has(key)) prints.delete(key);
      return { prints, fellBack };
    },
  };
}

// ---- browser -------------------------------------------------------------------------------------------
function base64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

// Sizes the composed SVG's root to the image so the browser rasterises the vectors at full resolution.
const sizedSvg = (svg, w, h) => svg.replace(/^(<svg[^>]*?) width="[^"]*" height="[^"]*"/, `$1 width="${w}" height="${h}"`);

export const FONT_FILES = {
  plex: '/fonts/ibm-plex-sans-latin-wght-normal.woff2',
  plexExt: '/fonts/ibm-plex-sans-latin-ext-wght-normal.woff2',
  fondamento: '/fonts/fondamento-latin-400-normal.woff2',
};

export function start(doc = document) {
  const $ = id => doc.getElementById(id);
  const ui = {
    byline: $('poster-byline'), bylineField: $('byline-field'),
    search: $('resort-search'), results: $('resort-results'), none: $('resort-none'), note: $('pick-note'), picks: $('picks'),
    title: $('poster-title'), editHint: $('edit-hint'), preview: $('poster-preview'), empty: $('preview-empty'), status: $('resort-status'),
    download: $('download'),
    downloadNote: $('download-note'), phoneNote: $('phone-note'), fontNote: $('font-note'),
    days: $('days-list'), daysNote: $('days-note'), daysDrop: $('days-drop'), daysInput: $('days-input'), daysClear: $('days-clear'),
    daysOrder: $('days-order'), daysOrderField: $('days-order-field'),
    sizes: doc.querySelectorAll('[data-size]'), orientation: $('orientation'), pdf: $('format-pdf'), paper: $('paper'), sharpness: $('sharpness'), cramped: $('cramped-note'), sheet: $('poster-preview').closest('.sheet'),
  };
  const checked = name => doc.querySelector(`input[name="${name}"]:checked`)?.value;
  const currentPage = () => pageFor(ui.paper.value, checked('orientation'), checked('design'));
  const readControls = () => ({
    format: checked('dl-format'), paper: ui.paper.value, orientation: checked('orientation'), design: checked('design'),
  });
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
    index: [], picks: [], plan: planPoster([]), titleEdited: false, query: '', results: [], suggesting: false, active: -1, busy: false,
    pistes: new Map(),    // resort id → { status: 'queued' | 'loading' | 'ok' | 'error', data?, abort? }
    terrain: new Map(),   // panel key → { status, svg? }
    ridges: null,         // ridge key → { status, print? } (ridgeWork's jobs)
    byId: new Map(),      // the index by resort id
    texts: new Map(),     // the visitor's wording by key (see `renamed`)
    manual: new Set(), dismissed: new Set(), left: [],   // picked by hand, chips removed, no place on the poster (mergePicks)
  };
  const memo = new Map();

  // ---- work queues: one Overpass request and one terrain panel at a time ----
  const pistesQueue = [], terrainQueue = [];
  let pistesBusy = false, terrainBusy = false;
  const named = () => renamed(state.picks, state.texts);   // the picks as the poster names them
  const isPicked = id => state.picks.some(p => p.id === id);
  const neededKeys = () => new Set(state.plan.panels.map(p => p.key));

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
        ridges.pump();   // a panel whose pistes have all settled can have its print drawn
        renderStatus();
        schedulePreview();
      }
    } finally { pistesBusy = false; }
  }

  const terrainJobs = workerClient(() => new Worker(new URL('./worker.mjs', import.meta.url), { type: 'module' }));

  async function drawTerrain(job, wide) {
    const requested = tilesFor(job.box, job.zoom);
    const tiles = await fetchTiles(requested);
    const { frame, core } = wide && tiles.size === requested.length ? reliefFrame(job) : job;
    // The Map is not used again, so its buffers can be transferred (detached) rather than copied.
    const list = [...tiles].map(([k, a]) => [k, a.buffer]);
    const terrain = { step: job.step, phoneStep: PHONE_CONTOUR.panel, fade: PANEL_FADE, core };
    const r = await terrainJobs.run({ frame, mPerUnit: job.mPerUnit, refLat: job.refLat, zoom: job.zoom, terrain, tiles: list },
      list.map(([, b]) => b));
    return r.terrainSvg;
  }

  // The prints run in a worker of their own: a print never delays a panel's terrain. Removing a pick stops (and
  // so restarts) this worker if its print is the one being drawn.
  const ridgeJobs = workerClient(() => new Worker(new URL('./worker.mjs', import.meta.url), { type: 'module' }));
  const ridges = ridgeWork({
    plan: () => state.plan, pistes: () => state.pistes,
    fetchTiles: list => fetchTiles(list), run: (msg, transfer) => ridgeJobs.run(msg, transfer), cancel: () => ridgeJobs.terminate(),
    onChange: () => { renderStatus(); schedulePreview(); },
    warn: (key, e) => console.warn(`ski poster: ${key}:`, e),
  });
  state.ridges = ridges.jobs;

  async function pumpTerrain() {
    if (terrainBusy) return;
    terrainBusy = true;
    try {
      while (terrainQueue.length) {
        const { spec, job } = terrainQueue.shift();
        if (state.terrain.get(spec.key) !== job) continue;
        if (!neededKeys().has(spec.key)) { state.terrain.delete(spec.key); continue; }
        job.status = 'loading';
        renderStatus();
        try {
          const svg = await drawTerrain(spec, job.wide);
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
    // Two or three routes can switch to alternating rows without reloading.
    // A wider drawing also serves the regular layouts, including maps-only.
    const count = state.plan.panels.length, tracks = days.days().filter(d => d.drawn);
    for (const spec of state.plan.panels) {
      const wide = (count === 2 || count === 3) && daysOn(spec, tracks).length > 0;
      const view = frameKey(spec.frame), previous = state.terrain.get(spec.key);
      if (previous?.view === view && (!wide || previous.wide)) continue;
      const job = { status: 'queued', view, wide };
      state.terrain.set(spec.key, job);
      terrainQueue.push({ spec, job });
    }
    pumpPistes();
    pumpTerrain();
    ridges.sync();
  }

  const okMap = (m, pick) => new Map([...m].filter(([, v]) => v.status === 'ok').map(([k, v]) => [k, pick(v)]));
  const data = () => ({
    byline: ui.byline.value.trim(),
    plan: state.plan, terrain: okMap(state.terrain, v => v.svg), pistes: okMap(state.pistes, v => v.data), ridges: ridges.prints(), memo, days: days.days(), texts: state.texts,
  });
  const currentTitle = page => (state.titleEdited ? ui.title.value.trim() : defaultTitle(state.plan.picks, page, days.days()));

  // ---- preview ----
  // A text changed on the preview; the title's wording is in its field, so both show the same.
  const editor = textEditor({
    preview: ui.preview, sheet: ui.sheet,
    read(key) {
      if (key === 'byline') return ui.byline.value;
      if (key === 'title') return state.titleEdited ? ui.title.value : '';
      return state.texts.get(key) ?? '';
    },
    write(key, value) {
      if (key === 'byline') { ui.byline.value = value; return; }
      if (key !== 'title') { state.texts.set(key, value); return; }
      ui.title.value = value;
      state.titleEdited = value.trim() !== '';
    },
    done() {
      namesChanged();
      renderStatus();
      schedulePreview(0);
    },
  });
  let previewTimer = 0;
  let lastPreview;
  function schedulePreview(delay = 150) {
    clearTimeout(previewTimer);
    previewTimer = setTimeout(renderPreview, delay);
  }
  function renderPreview() {
    const has = state.picks.length > 0, page = currentPage();
    ui.empty.hidden = has;
    ui.editHint.hidden = !has;
    ui.sheet?.style.setProperty('--sheet-ratio', `${page.w} / ${page.h}`);
    // compose escapes every name, so the markup is safe to insert
    // the preview's prints are object URLs (a few bytes each); downloads embed the data URLs
    const svg = has ? previewSvg({ ...data(), ridges: ridges.prints({ preview: true }), title: currentTitle(page), page }) : '';
    editor.draw(svg);
    lastPreview = { page, length: svg.length };
    renderSizes(svg.length, page);
  }

  // The approximate size beside each format, for the file the controls describe; empty while there is nothing to download.
  function renderSizes(previewLength, page) {
    let hints = {};
    if (state.picks.length) {
      const layout = layoutFor(state.plan, { page });
      const jpg = sizeHint(jpegBytes(pngSizeFor(`<svg viewBox="0 0 ${page.w} ${page.h}">`, maxPixels(), page)));
      const svg = svgBytes({
        previewLength, prints: layout.band ? ridges.prints() : new Map(), scales: ridgeScales(state.plan, layout, page, 300),
      });
      hints = { pdf: jpg, jpg, svg: sizeHint(svg) };
    }
    for (const el of ui.sizes) el.textContent = hints[el.dataset.size] ?? '';
  }

  // ---- one progress line, with individual retry actions only for failures ----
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
    let pending = false;
    for (const panel of state.plan.panels) {
      const t = state.terrain.get(panel.key);
      for (const entry of panel.entries) {
        const p = state.pistes.get(entry.id);
        const status = resortStatus(p, t);
        if (status === 'done') continue;
        if (status !== 'error') { pending = true; continue; }
        // A shared terrain failure has one retry even if the map has several resorts.
        const key = failed(p) ? entry.id : panel.key;
        if (seen.has(key)) continue;
        add(key, `${panel.numeral} · ${failed(p) ? entry.name : panel.name}`, status, {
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
    const mountains = mountainsStatus(state.plan, state.ridges);
    if (mountains === 'error') {
      add('mountains', 'Mountains', mountains, {
        text: RIDGE_FAILED,
        run: () => { ridges.retry(); renderStatus(); },
      });
    }
    if (pending || mountains === 'loading' || mountains === 'waiting') {
      add('progress', pending ? 'Maps' : 'Mountains', 'loading', {});
    }
    for (const k of rows.keys()) if (!seen.has(k)) rows.delete(k);
    const now = [...ui.status.children];
    if (now.length !== items.length || items.some((li, i) => li !== now[i])) {
      const focused = ui.status.contains(doc.activeElement) && doc.activeElement;
      ui.status.replaceChildren(...items);
      if (focused) (focused.isConnected ? focused : ui.status.querySelector('.retry') ?? ui.download).focus({ preventScroll: true });
    }
  }

  // ---- picks, chips, title, downloads ----
  function picksChanged() {
    if (!state.picks.length) { state.titleEdited = false; state.texts.delete('stats'); }   // a new poster starts with its own
    ui.title.disabled = !state.picks.length;
    namesChanged();
    renderChips();
    ensureWork();
    renderStatus();
    schedulePreview(0);
  }

  // The same maps under other names: nothing is loaded again.
  function namesChanged() {
    state.plan = planPoster(named(), days.days(), state.texts);
    renderDownloads();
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
        // its days stay in the list; the resort stays away until it is searched for
        state.manual.delete(entry.id);
        state.dismissed.add(entry.id);
        ui.note.textContent = '';
        syncPicks();
        // keyboard and mouse users carry on searching; on touch screens focusing would pop the keyboard up
        if (!matchMedia('(pointer: coarse)').matches) { quiet = true; ui.search.focus(); quiet = false; }
      });
      li.append(name, x);
      return li;
    }));
  }

  const printFontNote = ui.fontNote.textContent;
  function renderDownloads() {
    const page = currentPage(), screen = !!page.px;
    ui.bylineField.hidden = !page.design;
    const suggested = defaultTitle(state.plan.picks, page, days.days());
    ui.title.placeholder = suggested || 'Pick a resort first';
    if (!state.titleEdited) ui.title.value = suggested;
    ui.orientation.hidden = ui.pdf.hidden = screen;   // a screen is portrait, and never a PDF
    if (!formatsFor(page).includes(checked('dl-format'))) doc.querySelector(`input[name="dl-format"][value="${formatsFor(page)[0]}"]`).checked = true;
    const format = checked('dl-format');
    // Illustrator and Inkscape ignore the embedded @font-face data, so SVG downloads say which fonts to install
    ui.fontNote.hidden = format !== 'svg';
    ui.fontNote.textContent = screen ? printFontNote.replace(/PDF\.$/, 'JPG.') : printFontNote;
    ui.phoneNote.hidden = screen || maxPixels() >= PNG.w * PNG.h;   // a phone draws the phone size in full
    ui.sharpness.textContent = sharpnessLine(page, format === 'svg' ? null
      : pngSizeFor(`<svg viewBox="0 0 ${page.w} ${page.h}">`, maxPixels(), page));
    ui.cramped.hidden = screen || !state.plan.panels.length || !layoutFor(state.plan, { page }).cramped;
    ui.download.disabled = !state.picks.length || state.busy;
    return page;
  }

  // Picks made by hand come before those the days add: a tenth resort is refused only when nine were picked by hand.
  function pick(entry) {
    const byHand = state.picks.filter(p => state.manual.has(p.id)), { picks, note } = addPick(byHand, entry);
    ui.note.textContent = note ?? '';
    if (picks === byHand) return;
    state.manual.add(entry.id);
    state.dismissed.delete(entry.id);
    ui.search.value = '';
    closeResults();
    syncPicks();
  }

  // ---- your days: the files, their rows, and the resorts they add ----
  let indexReady, indexFailed;
  const index = new Promise((resolve, reject) => { indexReady = resolve; indexFailed = reject; });
  index.catch(() => {});   // reported where the index is fetched
  const days = dayList({
    resorts: () => index,
    initialOrder: 'oldest',
    // resorts are added once every file is read: a season of files then plans the poster once
    onChange: () => (days.busy() ? renderDays() : syncPicks()),
  });

  // A change of days can change a map's frame or its number even if the same resorts are selected.
  function syncPicks() {
    const selected = days.days();
    Object.assign(state, mergePicks({ ...state, days: selected }));
    state.picks = orderDayPicks(state.picks, selected);
    renderDays();
    picksChanged();
    // a dated CSV takes the only resort there is, which its menu shows as chosen
    const waiting = days.rows().find(r => r.totals && r.date && !r.resortIds.length);
    if (waiting && state.picks.length === 1) days.place(waiting.id, { date: waiting.date, resortId: state.picks[0].id });
  }

  let filesAdded = false;
  const addFiles = files => { filesAdded = true; days.add(files); };

  const dayRows = new Map();   // Keep the inputs and buttons when their row moves or files are added.
  const cancelDayDrag = enableDayDrag(ui.days, days.moveTo);
  const longDate = date => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const resortName = id => state.byId.get(id)?.name ?? '';

  function dayRow(row) {
    const li = doc.createElement('li'), what = doc.createElement('span');
    const place = row.resortIds.map(resortName).join(' · ');
    what.className = 'what';
    if (row.reason) {
      li.className = 'out';
      what.textContent = `${row.file}: ${row.reason}`;
      li.append(what);
    } else if (row.options.length > 1) {
      const date = doc.createElement('span'), select = doc.createElement('select');
      date.className = 'date';
      date.textContent = longDate(row.date);
      select.setAttribute('aria-label', `Resort on ${longDate(row.date)}`);
      select.append(...row.options.map(id => new Option(resortName(id), id, false, id === row.resortIds[0])));
      // choosing a resort asks for it, even if its chip was removed before
      select.addEventListener('change', () => { state.dismissed.delete(select.value); days.setResort(row.id, select.value); });
      what.classList.add('place');
      what.append(date, select);
      li.append(what);
    } else {
      what.textContent = `${longDate(row.date)} · ${place}`;
      li.append(what);
    }
    return { li, actions: addActions(li, row) };
  }

  // The numbers of a Garmin CSV, with a date field and a resort menu: the file names neither.
  function csvRow(row) {
    const [li, what, needs, date, select] = ['li', 'span', 'span', 'input', 'select'].map(tag => doc.createElement(tag));
    const { km, m } = amounts({ km: row.totals.distance / 1000, m: row.totals.descent }), numbers = `${km} km · ${m} m`;
    li.className = 'csv';
    what.className = 'what';
    needs.className = 'needs';
    what.append(numbers, needs);
    date.type = 'date';
    date.min = '1980-01-01';   // a year half typed (0002) is no date yet
    date.max = new Date(Date.now() - new Date().getTimezoneOffset() * 60e3).toISOString().slice(0, 10);
    date.setAttribute('aria-label', `Date of ${row.file}`);
    select.setAttribute('aria-label', `Resort of ${row.file}`);
    const place = () => days.place(row.id, { date: date.validity.valid && date.value ? date.value : null, resortId: select.value || null });
    date.addEventListener('change', place);
    select.addEventListener('change', () => { state.dismissed.delete(select.value); place(); });
    li.append(what);
    const actions = addActions(li, row), fields = doc.createElement('span');
    fields.className = 'place';
    fields.append(date, select);
    li.append(fields);
    let shown;
    const update = now => {
      const { options, chosen, needs: text } = csvChoices(now, state.picks), key = JSON.stringify([options, chosen]);
      needs.textContent = text && ` · ${text}`;
      if (key === shown) return;
      shown = key;
      select.replaceChildren(...(chosen ? [] : [new Option(options.length ? 'Choose resort' : 'Add its resort above', '')]),
        ...options.map(id => new Option(resortName(id), id, false, id === chosen)));
    };
    return { li, actions, update };
  }

  function addActions(li, row) {
    const group = doc.createElement('span'), x = doc.createElement('button');
    li.title = row.file;
    if (!row.reason) {
      const grip = doc.createElement('span');
      grip.className = 'day-grip';
      grip.title = 'Drag to reorder';
      grip.setAttribute('aria-hidden', 'true');  // The arrow buttons provide keyboard and single-click moves.
      li.prepend(grip);
    }
    group.className = 'actions';
    const move = (step, arrow) => {
      const button = doc.createElement('button');
      button.type = 'button';
      button.textContent = arrow;
      button.addEventListener('click', () => {
        days.move(row.id, step);
        (button.disabled ? (step < 0 ? down : up) : button).focus({ preventScroll: true });
        li.scrollIntoView({ block: 'nearest' });
      });
      group.append(button);
      return button;
    };
    const up = !row.reason && move(-1, '↑'), down = !row.reason && move(1, '↓');
    x.type = 'button';
    x.className = 'remove';
    x.textContent = '×';
    x.addEventListener('click', () => {
      const next = (li.nextElementSibling ?? li.previousElementSibling)?.querySelector('.remove') ?? ui.daysInput;
      days.remove(row.id);
      next.focus();
    });
    group.append(x);
    li.append(group);
    let linked;
    return (now, index, count) => {
      if (linked !== now.resortIds) {
        linked = now.resortIds;
        const label = row.reason || row.totals ? row.file : `${longDate(now.date)}, ${linked.map(resortName).join(' · ')}`;
        x.setAttribute('aria-label', `Remove ${label}`);
        if (up) up.setAttribute('aria-label', `Move ${label} up`);
        if (down) down.setAttribute('aria-label', `Move ${label} down`);
      }
      if (row.reason) return;
      up.hidden = down.hidden = count < 2;
      up.disabled = index === 0;
      down.disabled = index === count - 1;
    };
  }

  function renderDays() {
    cancelDayDrag();
    const rows = days.rows(), ids = new Set(rows.map(r => r.id)), busy = days.busy(), ignored = days.ignored();
    const count = rows.filter(r => !r.reason).length;
    ui.daysOrderField.hidden = count < 2;
    const order = days.order();
    ui.daysOrder.value = order === 'custom' ? '' : order;
    const focused = ui.days.contains(doc.activeElement) ? doc.activeElement : null;
    for (const [id, { li }] of dayRows) if (!ids.has(id)) { li.remove(); dayRows.delete(id); }
    let position = 0;
    for (const [i, row] of rows.entries()) {
      if (!dayRows.has(row.id)) dayRows.set(row.id, row.totals ? csvRow(row) : dayRow(row));
      const { li, update, actions } = dayRows.get(row.id);
      if (count > 1 && !busy && !row.reason) li.dataset.dayId = row.id;
      else delete li.dataset.dayId;
      if (ui.days.children[i] !== li) ui.days.insertBefore(li, ui.days.children[i] ?? null);
      update?.(row);
      actions(row, position, count);
      if (!row.reason) position++;
    }
    if (focused?.isConnected && focused !== doc.activeElement) focused.focus();
    ui.daysClear.hidden = !rows.length && !ignored && !busy;
    const notes = [];
    if (state.indexFailed && filesAdded) notes.push(INDEX_FAILED);
    if (busy) notes.push(`Reading ${Math.min(busy.done + 1, busy.total)} of ${busy.total}…`);
    if (ignored) notes.push(`${ignored} other ${ignored === 1 ? 'file' : 'files'} ignored.`);
    if (state.left.length) notes.push(`Not on the poster (up to nine resorts): ${state.left.map(r => r.name).join(', ')}.`);
    const note = notes.join(' ');
    if (ui.daysNote.textContent !== note) ui.daysNote.textContent = note;
  }

  ui.daysInput.addEventListener('change', () => {
    const files = [...ui.daysInput.files];
    ui.daysInput.value = '';   // choosing the same file again counts
    addFiles(files);
  });
  ui.daysOrder.addEventListener('change', () => { days.sortBy(ui.daysOrder.value); ui.days.scrollTop = 0; });
  ui.daysClear.addEventListener('click', () => { days.clear(); ui.daysInput.focus(); });

  // A drop beside the area must not make the browser open the file and leave the page, so all of it takes files.
  const carriesFiles = e => [...(e.dataTransfer?.types ?? [])].includes('Files');
  const over = on => ui.daysDrop.classList.toggle('over', on);
  window.addEventListener('dragover', e => {
    if (!carriesFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    over(true);
  });
  window.addEventListener('dragleave', e => { if (!e.relatedTarget) over(false); });
  window.addEventListener('drop', async e => {
    over(false);
    if (!carriesFiles(e)) return;
    e.preventDefault();
    addFiles(await droppedFiles(e.dataTransfer));
  });

  // ---- search: a combobox with a keyboard-navigable list ----
  // An empty box suggests the largest resorts on focus, click, an arrow key or when it is cleared; nothing is active
  // then, so Enter picks nothing until an arrow key has moved. quiet: focus given back by the page opens nothing.
  let quiet = false;
  function suggest() {
    if (quiet || state.results.length || ui.search.value.trim() || !state.index.length) return;
    Object.assign(state, { query: '', results: largestResorts(state.index), suggesting: true, active: -1 });
    renderResults();
  }
  function closeResults() {
    Object.assign(state, { query: '', results: [], suggesting: false, active: -1 });
    renderResults();
  }
  function heading() {
    const li = doc.createElement('li');
    li.className = 'heading';
    li.setAttribute('role', 'presentation');
    li.textContent = 'Large resorts';
    return li;
  }
  function renderResults(scroll = false) {
    const options = state.results.map((r, i) => {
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
    });
    ui.results.replaceChildren(...(state.suggesting ? [heading()] : []), ...options);
    const open = state.results.length > 0;
    ui.results.hidden = !open;
    ui.none.textContent = resultsNote(state.query, state.results);   // a live region: read out when it changes
    ui.search.setAttribute('aria-expanded', String(open));
    if (state.active >= 0 && open) {
      ui.search.setAttribute('aria-activedescendant', `resort-option-${state.active}`);
      if (scroll) options[state.active]?.scrollIntoView({ block: 'nearest' });
    } else ui.search.removeAttribute('aria-activedescendant');
  }

  ui.search.addEventListener('input', () => {
    state.query = ui.search.value;
    state.results = searchResorts(state.index, state.query);
    state.suggesting = false;
    state.active = state.results.length ? 0 : -1;
    if (state.query.trim()) renderResults(); else suggest();
  });
  ui.search.addEventListener('focus', suggest);
  ui.search.addEventListener('click', suggest);
  ui.search.addEventListener('keydown', e => {
    const n = state.results.length;
    if (!n && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { suggest(); if (state.results.length) e.preventDefault(); }
    else if (e.key === 'ArrowDown' && n) { state.active = (state.active + 1) % n; renderResults(true); e.preventDefault(); }
    else if (e.key === 'ArrowUp' && n) { state.active = (state.active > 0 ? state.active : n) - 1; renderResults(true); e.preventDefault(); }
    else if (e.key === 'Enter') { e.preventDefault(); if (state.active >= 0 && n) pick(state.results[state.active]); }
    else if (e.key === 'Escape') {
      e.preventDefault();   // a search input clears itself on Escape, which would open the suggestions again
      if (n || state.query) closeResults(); else ui.search.value = '';
    }
  });
  ui.results.addEventListener('mousedown', e => e.preventDefault());   // keep focus in the search box
  ui.search.addEventListener('blur', () => setTimeout(() => {
    if (doc.activeElement !== ui.search) closeResults();
  }, 150));

  ui.title.addEventListener('input', () => {
    state.titleEdited = ui.title.value.trim() !== '';
    schedulePreview(300);
  });

  for (const r of doc.querySelectorAll('input[name="dl-format"]')) r.addEventListener('change', renderDownloads);
  ui.byline.addEventListener('input', () => schedulePreview(200));
  for (const el of [ui.paper, ...doc.querySelectorAll('input[name="orientation"], input[name="design"]')]) {
    el.addEventListener('change', () => {
      const page = renderDownloads();
      // Keep the SVG in place for A1–A4, without cancelling pending edits or map updates.
      if (lastPreview && samePreviewLayout(lastPreview.page, page)) renderSizes(lastPreview.length, page);
      else schedulePreview(0);
    });
  }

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
      // the controls are read once, here: changing the paper while the file is made does not change this file
      const { format, page } = downloadSpec(readControls, state.plan);
      const px = format === 'svg' ? null : pngSizeFor(`<svg viewBox="0 0 ${page.w} ${page.h}">`, maxPixels(), page);
      const layout = layoutFor(state.plan, { page });
      const scales = layout.band ? ridgeScales(state.plan, layout, page, px?.dpi ?? 300) : new Map();
      const fonts = await loadFonts();
      // Sharpen; a print that lands or is redrawn meanwhile gets another pass (at most three in all). The snapshot is
      // taken right after the last pass, with no wait in between, so what was sharpened is what goes in.
      let sharp = { prints: new Map(), fellBack: false };
      for (let pass = 0; pass < 3 && scales.size; pass++) {
        ui.downloadNote.textContent = 'Sharpening mountains for print…';
        sharp = await ridges.sharp(scales);
        if (sharp.fellBack || !bandPrints({ scales, sharp: sharp.prints, prints: ridges.prints() }).soft) break;
      }
      const d = data();   // snapshot the plan and its data together
      const band = bandPrints({ scales, sharp: sharp.prints, prints: d.ridges });
      const svg = posterSvg({ ...d, ridges: band.ridges, title: currentTitle(page), fonts, page });
      // the same moment as the snapshot: whatever had not arrived is not in the file
      const notes = downloadNotes({ plan: d.plan, pistes: state.pistes, terrain: state.terrain, ridges: state.ridges });
      if (band.soft) notes.push(SHARP_NOTE);
      const name = 'ski-poster' + fileSuffix(page);
      if (format === 'svg') save(new Blob([physicalSvg(svg, page)], { type: 'image/svg+xml' }), `${name}.svg`);
      else {
        const { width, height } = pngSizeFor(svg, maxPixels(), page);
        const jpeg = await rasterise(sizedSvg(svg, width, height), width, height, { type: 'image/jpeg', quality: 0.92 });
        if (format === 'jpg') save(jpeg, `${name}.jpg`);
        else {
          const pdf = pdfFromJpeg(new Uint8Array(await jpeg.arrayBuffer()), { width, height, mm: page.mm });
          save(new Blob([pdf], { type: 'application/pdf' }), `${name}.pdf`);
        }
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

  // ---- the resort index ----
  picksChanged();
  fetch('/ski/make/resorts.json')
    .then(res => { if (!res.ok) throw new Error(`HTTP ${res.status}`); return res.json(); })
    .then(json => {
      state.index = json.resorts;
      state.byId = new Map(json.resorts.map(r => [r.id, r]));
      indexReady(state.index);
      ui.search.disabled = false;
      ui.search.placeholder = 'Zermatt, Niseko, Les Trois Vallées…';
    })
    .catch(e => {
      console.error('ski poster: resort index', e);
      ui.search.placeholder = 'Resort list unavailable';
      ui.note.textContent = INDEX_FAILED;
      state.indexFailed = true;
      indexFailed(e);
      renderDays();
    });
}
