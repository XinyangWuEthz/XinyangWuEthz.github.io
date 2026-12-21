// The poster as one self-contained SVG: paper and grain, the ridge band of engraved prints, nested terrain and line
// maps, resort dots and peaks with labels, Fondamento numerals, scale bars, title, statistics, legend and
// attribution, fonts embedded.
// Draws into the boxes of layoutPoster / layoutMaps, on the layout's page (1000 × 1414.2 page units for the poster
// and all maps; a single map's page is cut to that map).
import { PALETTE, PISTE_COLOURS } from './style.mjs';
import { LIFT_LAYER } from './lines.mjs';
import { labelBox, labelSide, letters, placeLabels } from './labels.mjs';
import { PAGE } from './layout.mjs';
import { TRACK_PISTES, RIDE_LAYER, TRACK_RUN_WIDTH } from './tracks.mjs';

// The Atlas colophon's terrain credit after the OSM / OpenSkiMap credit (src/pages/ski.astro).
export const ATTRIBUTION = '© OpenStreetMap contributors (ODbL) · OpenSkiMap · Contours and mountain relief from AWS Terrain Tiles '
  + '(Mapzen), built from SRTM, EU-DEM (produced using Copernicus data) and other public sources';

// Secondary greys of the Atlas page: captions and keys, list text, scale labels.
const GREY = '#6e6f6b', GREY_DARK = '#454641';
const PLEX = "'IBM Plex Sans', sans-serif", FONDAMENTO = 'Fondamento, serif';
const LINE = 0.6;   // page units per Atlas screen pixel for every stroke width (Atlas maps are drawn ~1 px per unit)
const LABEL = 11;   // label type, page units; labelBox models 12 px type, so its geometry scales by LABEL / 12
const CAPTION = { numeral: 26, name: 13.5, country: 9.5 };
const COUNTRY_MIN = 7.5;   // the country line shrinks no further than this

const r2 = v => Math.round(v * 100) / 100;
const r3 = v => Math.round(v * 1000) / 1000;
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fmt = n => n.toLocaleString('en-US').replace(/,/g, '\u2009');   // as the Atlas: thin-space thousands
const textW = (s, size, em = 0.56) => letters(s, em) * size * em;

// Every text but the data credit can be rewritten by the visitor: texts is a Map<key, text>, an empty one leaves the
// poster's own. On the preview each such text carries its key and its full wording (before it is cut to fit), for the
// editor (browser/textEdit.mjs); page() takes both out of a download.
export const written = (texts, key) => texts?.get(key)?.trim() || '';
const EDIT_ATTRS = / data-(?:text|value)="[^"]*"/g;

/** A mountain's text as its name and height: trailing digits are the height ("K2" has none). */
export function splitHeight(s) {
  const m = s.trim().match(/^(?:(.*?)\s+)?(\d[\d\s.,'’]*(?:m)?)$/);
  return m ? { name: m[1] ?? '', alt: m[2] } : { name: s.trim(), alt: '' };
}
const nameAndHeight = (name, alt) => [name, alt].filter(v => v !== '' && v != null).join(' ');

/** "N resorts · X km of pistes · highest point Y m" ("1 resort" in the singular). */
export function statsLine({ resorts, pisteKm, top }) {
  return `${resorts} ${resorts === 1 ? 'resort' : 'resorts'} · ${fmt(pisteKm)} km of pistes · highest point ${fmt(top)} m`;
}

/** Rewrites every id="x", url(#x) and (xlink:)href="#x" to prefix-x, so nested maps never share an id. */
export function scopeIds(svg, prefix) {
  return svg
    .replace(/(\sid=")([^"]+)"/g, `$1${prefix}-$2"`)
    .replace(/url\(#([^)]+)\)/g, `url(#${prefix}-$1)`)
    .replace(/(href=")#([^"]+)"/g, `$1#${prefix}-$2"`);
}

// ---- nested maps ---------------------------------------------------------------------------------------
// renderMap's SVGs are drawn for screens: strokes are `non-scaling-stroke`, so their width would stay in
// output pixels (hairlines in a 7000 px PNG). On the poster strokes scale with the page instead: a width of
// N Atlas pixels becomes N × LINE page units, i.e. N × LINE / s map units for a map drawn at s page units
// per map unit.
const scale = (v, f) => v.replace(/px/g, '').trim().split(/[\s,]+/).map(n => r3(parseFloat(n) * f)).join(' ');

function printTerrain(svg, f) {
  return svg.replace(/\svector-effect="non-scaling-stroke"/g, '')
    .replace(/stroke-width="([^"]+)"/g, (_, w) => `stroke-width="${scale(w, f)}"`);
}

// A lines SVG carries a <style> (`path{…}` for every path, `.layer path{…}` per layer). Inline CSS applies to
// the whole document, so nested as is it would restyle the terrain contours and every other map. The rules
// become presentation attributes on their layer's group (paths inherit them) and the stylesheet and the
// class names go. Attributes also survive editors with weak CSS support (Illustrator, older Inkscape).
const SCALED = new Set(['stroke-width', 'stroke-dasharray']);
function declarations(css, f) {
  return css.split(';').filter(d => d.trim()).map(d => {
    const i = d.indexOf(':'), k = d.slice(0, i).trim(), v = d.slice(i + 1).trim();
    return [k, SCALED.has(k) ? scale(v, f) : v];
  }).filter(([k]) => k !== 'vector-effect');
}
function inlineLineStyles(svg, f) {
  let base = [];
  const layers = new Map();
  for (const [, css] of svg.matchAll(/<style>([\s\S]*?)<\/style>/g)) {
    for (const [, selector, decls] of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
      const sel = selector.trim(), layer = sel.match(/^\.([\w-]+) path$/);
      if (sel === 'path') base = declarations(decls, f);
      else if (layer) layers.set(layer[1], declarations(decls, f));
      else throw new Error(`compose: cannot inline the line style "${sel}"`);
    }
  }
  return svg.replace(/<style>[\s\S]*?<\/style>/g, '').replace('<defs></defs>', '')
    .replace(/<g class="([\w-]+)">/g, (_, name) => {
      const attrs = new Map([...base, ...(layers.get(name) ?? [])]);
      return `<g${[...attrs].map(([k, v]) => ` ${k}="${esc(v)}"`).join('')}>`;
    });
}

// Replaces a standalone SVG's root tag so it fills `box` on the page (keeping its own viewBox).
function nest(svg, box) {
  const root = svg.match(/^<svg[^>]*>/)?.[0];
  const viewBox = root?.match(/viewBox="([^"]+)"/)?.[1];
  if (!viewBox) throw new Error('compose: a nested map has no viewBox');
  return `<svg x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" viewBox="${viewBox}" preserveAspectRatio="none">`
    + svg.slice(root.length).replace(/<image href=/g, '<image xlink:href=');
}

// ---- text ----------------------------------------------------------------------------------------------
// edit: { key, value } of a text the visitor can rewrite.
function text(x, y, content, { size, weight, fill = PALETTE.ink, anchor, family, spacing, halo, edit } = {}) {
  const a = ` x="${r2(x)}" y="${r2(y)}"` + (family ? ` font-family="${family}"` : '') + ` font-size="${r2(size)}"`
    + (weight ? ` font-weight="${weight}"` : '') + (anchor ? ` text-anchor="${anchor}"` : '')
    + (spacing ? ` letter-spacing="${spacing}"` : '');
  // A paper outline under the letters (the Atlas text-shadow), drawn as its own copy for editors without paint-order.
  const under = halo ? `<text${a} fill="${PALETTE.paper}" stroke="${PALETTE.paper}" stroke-width="${r2(halo)}" stroke-linejoin="round">${content}</text>` : '';
  const own = edit ? ` data-text="${esc(edit.key)}" data-value="${esc(edit.value)}"` : '';
  return `${under}<text${a} fill="${fill}"${own}>${content}</text>`;
}

// The Atlas peak label (RegionMap .peak: <b>name</b><small>alt</small>): the name at weight 450, the height
// after it smaller, lighter and grey. name and alt are markup-ready (escaped) strings; either may be empty.
function peakLabel(x, y, name, alt, { size = LABEL, anchor, halo, edit } = {}) {
  const height = alt === '' || alt == null ? ''
    : `<tspan${name ? ` dx="${r2(size * 0.3)}"` : ''} font-size="${r2(size * 0.85)}" font-weight="400" fill="${GREY}">${alt}</tspan>`;
  return text(x, y, name + height, { size, weight: 450, anchor, halo, edit });
}
const peakLabelW = (name, alt, size) => textW(name, size) + (alt ? (name ? 0.3 * size : 0) + textW(alt, 0.85 * size) : 0);

// Shrinks to minSize to fit maxW, then cuts with an ellipsis.
function fit(s, size, maxW, minSize, em = 0.56) {
  if (textW(s, size, em) <= maxW) return { s, size };
  const smaller = Math.max(minSize, maxW / (letters(s, em) * em));
  if (textW(s, smaller, em) <= maxW + 1e-6) return { s, size: smaller };   // it fits exactly, but for rounding
  let n = Math.max(1, Math.floor(maxW / (smaller * em)) - 1);
  while (n > 1 && letters(s.slice(0, n), em) > maxW / (smaller * em) - 1) n--;   // wide letters: fewer fit
  return { s: s.slice(0, n).trimEnd() + '…', size: smaller };
}

// ---- one map: terrain, lines, marks, labels, scale bar, caption ----------------------------------------
const NICE = [1, 2, 5, 10];
function niceDistance(m) {
  const p = 10 ** Math.floor(Math.log10(m));
  return NICE.map(f => f * p).reduce((a, b) => (Math.abs(Math.log(b / m)) < Math.abs(Math.log(a / m)) ? b : a));
}
const distanceLabel = d => (d >= 1000 ? `${d / 1000} km` : `${d} m`);
const hits = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

// The Atlas scale bar (RegionSection .scale): thin ink border, left half filled, label beside it. Sits in the first corner
// of the map that is clear of every label and dot.
function scaleBar(m, panel, taken, texts) {
  const key = `scale:${panel.key}`;
  const d = niceDistance(0.2 * panel.w * panel.mPerUnit), label = written(texts, key) || distanceLabel(d);
  const w = d / panel.mPerUnit * (m.w / panel.w), h = 4, size = 9.5, inset = 8;
  const full = w + 6 + textW(label, size);
  const corners = [[m.x + inset, m.y + m.h - inset - h], [m.x + m.w - inset - full, m.y + m.h - inset - h],
    [m.x + m.w - inset - full, m.y + inset], [m.x + inset, m.y + inset]];
  const [x, y] = corners.find(([x, y]) => !taken.some(t => hits({ x0: x, x1: x + full, y0: y - 3, y1: y + h + 3 }, t))) ?? corners[0];
  return `<g stroke="${PALETTE.ink}" stroke-width="${r2(LINE * 1.25)}">`
    + `<rect x="${r2(x)}" y="${r2(y)}" width="${r2(w / 2)}" height="${h}" fill="${PALETTE.ink}"/>`
    + `<rect x="${r2(x + w / 2)}" y="${r2(y)}" width="${r2(w / 2)}" height="${h}" fill="${PALETTE.paper}"/></g>`
    + text(x + w + 6, y + h / 2 + 0.35 * size, esc(label), { size, weight: 500, fill: GREY_DARK, halo: 2.4, edit: { key, value: label } });
}

function marksAndLabels(m, panel) {
  const s = m.w / panel.w, k = LABEL / 12, u = px => px * k;   // labelBox px → page units
  const ppu = s / k;                                           // labelBox px per map unit at this size
  const marks = panel.marks ?? [];
  const ordered = [...marks.filter(p => p.kind === 'resort'), ...marks.filter(p => p.kind === 'peak')];
  // Peaks show their altitude after the name; the label box covers both.
  // One the visitor wrote is drawn even where it covers something: a label that is gone cannot be changed back.
  const frame = { w: panel.w, h: panel.h };
  const placed = placeLabels(ordered.map(p => (p.kind === 'peak' ? { ...p, name: nameAndHeight(p.name, p.alt) } : p)), frame, ppu, 4)
    .map(p => (p.side || !p.written ? p : { ...p, side: labelSide(p, frame, ppu) ?? 'b' }));
  const page = p => [m.x + p.x * s, m.y + p.y * s];
  const taken = [];
  let symbols = '', labels = '';
  placed.forEach((p, i) => {
    const mark = ordered[i], [X, Y] = page(p);
    if (mark.kind === 'peak' && !p.side) return;   // an unnamed triangle says nothing
    symbols += mark.kind === 'resort'
      ? `<circle cx="${r2(X)}" cy="${r2(Y)}" r="${r2(u(3))}" fill="${PALETTE.vermilion}"/>`
      : `<path d="M${r2(X)} ${r2(Y - u(4.5))}L${r2(X + u(4.5))} ${r2(Y + u(3.5))}L${r2(X - u(4.5))} ${r2(Y + u(3.5))}Z" fill="${PALETTE.ink}"/>`;
    taken.push({ x0: X - u(5), x1: X + u(5), y0: Y - u(5), y1: Y + u(5) });
    if (!p.side) return;
    const b = labelBox(p, ppu, p.side);
    taken.push({ x0: m.x + b.x0 * s, x1: m.x + b.x1 * s, y0: m.y + b.y0 * s, y1: m.y + b.y1 * s });
    const [x, y, anchor] = {
      r: [X + u(8), Y + 0.35 * LABEL], l: [X - u(8), Y + 0.35 * LABEL, 'end'],
      b: [X, Y + u(19), 'middle'], br: [X - u(5), Y + u(19)], bl: [X + u(5), Y + u(19), 'end'],
    }[p.side];
    const edit = { key: mark.key, value: p.name };
    labels += mark.kind === 'resort'
      ? text(x, y, esc(mark.name), { size: LABEL, weight: 500, anchor, halo: u(3), edit })
      : peakLabel(x, y, esc(mark.name), esc(mark.alt), { anchor, halo: u(3), edit });
  });
  return { svg: symbols + labels, taken };
}

function caption(cell, panel, texts) {
  const m = cell.map, gap = 8;
  const numW = textW(panel.numeral, CAPTION.numeral, /^[IVX]+$/.test(panel.numeral) ? 0.5 : 0.7);   // other letters are wider
  const key = `sub:${panel.key}`, own = written(texts, key);
  const cEm = 0.68, numbers = own ? '' : panel.numbers ?? '';
  let country = own || (panel.country ?? '').toUpperCase();
  if (numbers) {
    // the numbers follow the country; where both do not fit at the smallest size, the country gives way
    const both = country ? `${country} · ${numbers}` : numbers;
    country = textW(both, COUNTRY_MIN, cEm) <= cell.w - numW - gap ? both : numbers;
  }
  const need = Math.max(textW(panel.name, CAPTION.name), textW(country, CAPTION.country, cEm));
  // Aligned with the map; slides left (never past the cell) when the name would run out of the cell.
  const x0 = m.x - Math.max(0, Math.min(m.x - cell.x, m.x + numW + gap + need - (cell.x + cell.w)));
  const avail = cell.x + cell.w - (x0 + numW + gap);
  const name = fit(panel.name, CAPTION.name, avail, 10), ctry = numbers
    ? { s: country, size: Math.min(CAPTION.country, avail / (country.length * cEm)) }   // never cut
    : fit(country, CAPTION.country, avail, COUNTRY_MIN, cEm);
  return text(x0, cell.y + 27, esc(panel.numeral), { size: CAPTION.numeral, family: FONDAMENTO, edit: numeralEdit(panel) })
    + text(x0 + numW + gap, cell.y + 15, esc(name.s), { size: name.size, weight: 500, edit: { key: panel.nameKey, value: panel.name } })
    + (country ? text(x0 + numW + gap, cell.y + 29.5, esc(ctry.s), { size: ctry.size, fill: GREY, spacing: r2(ctry.size * 0.08), edit: { key, value: country } }) : '');
}

function drawPanel(cell, panel, texts) {
  const m = cell.map, f = LINE / (m.w / panel.w), id = `poster-p${cell.index}`;
  const { svg, taken } = marksAndLabels(m, panel);
  return nest(printTerrain(scopeIds(panel.terrainSvg, `${id}t`), f), m)
    + nest(inlineLineStyles(scopeIds(panel.linesSvg, `${id}l`), f), m)
    + svg + (panel.mPerUnit ? scaleBar(m, panel, taken, texts) : '') + caption(cell, panel, texts);
}

// ---- ridge band ----------------------------------------------------------------------------------------
const BAND_NUMERAL = 16;
// The numeral under a mountain and the one by its map are one text.
const numeralEdit = ({ key, numeral }) => ({ key: `numeral:${key}`, value: numeral });
const numeralUnder = (x, y, entry) => text(x, y, esc(entry.numeral), { size: BAND_NUMERAL, family: FONDAMENTO, anchor: 'middle', halo: 3, edit: numeralEdit(entry) });
const altText = alt => (alt === undefined || alt === null || alt === '' ? ''
  : Number.isFinite(Number(alt)) ? fmt(Math.round(Number(alt))) : String(alt));

// The summit label above a print, centred on its summit column and kept inside the band; at most one slot pitch
// wide (shrunk, then the name cut) so neighbours' labels do not run into each other.
function bandLabel(band, slot, pitch, entry, texts) {
  const key = `summit:${entry.key}`, own = written(texts, key);
  const label = own ? splitHeight(own) : entry;
  const name = label.name ? String(label.name) : '', alt = altText(label.alt);
  if (!name && !alt) return '';
  const maxW = Math.min(pitch, band.w);
  let size = LABEL, shown = name;
  if (peakLabelW(shown, alt, size) > maxW) size = Math.max(8, size * maxW / peakLabelW(shown, alt, size));
  while (shown && peakLabelW(shown, alt, size) > maxW) shown = shown.length > 2 ? `${shown.slice(0, -2).trimEnd()}…` : '';
  const w = peakLabelW(shown, alt, size);
  const peakX = Number.isFinite(entry.peakX) ? entry.peakX : 0.5;
  const x = Math.min(Math.max(slot.x + peakX * slot.w, band.x + w / 2), band.x + band.w - w / 2);
  return peakLabel(x, slot.y - 4, esc(shown), esc(alt), { size, anchor: 'middle', halo: 3, edit: { key, value: nameAndHeight(name, alt) } });
}

// Prints in panel order, each later one over the earlier (the PNGs are transparent, their sides faded); then the
// labels and numerals over all of them. A slot without a print keeps its numeral.
function drawBand(band, entries, texts) {
  const slots = band.slots, pitch = slots.length > 1 ? slots[1].x - slots[0].x : band.w;
  let prints = '', marks = '';
  slots.forEach((s, i) => {
    const e = entries?.[i];
    if (!e) return;
    // The paper first, so this mountain hides the slots before it where they overlap; then its ink.
    const image = href => `<image x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" xlink:href="${esc(href)}"/>`;
    if (e.png) prints += (e.paper ? image(e.paper) : '') + image(e.png);
    if (e.png) marks += bandLabel(band, s, pitch, e, texts);
    if (e.numeral) marks += numeralUnder(s.x + s.w / 2, s.y + s.h + BAND_NUMERAL, e);
  });
  return prints + marks;
}

// ---- page ----------------------------------------------------------------------------------------------
const LATIN = 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD';
const LATIN_EXT = 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF';
const face = (family, data, weight, range) => `@font-face{font-family:'${family}';font-style:normal;font-weight:${weight};`
  + `src:url(data:font/woff2;base64,${data}) format('woff2')${range ? `;unicode-range:${range}` : ''}}`;

// The Atlas paper grain (src/components/ski/SkiDefs.astro), laid over everything with multiply.
const GRAIN = '<filter id="poster-grain" x="0" y="0" width="100%" height="100%">'
  + '<feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="3" seed="4" result="g"/>'
  + '<feColorMatrix in="g" type="matrix" values="0 0 0 0 .3  0 0 0 0 .3  0 0 0 0 .28  0 0 0 .16 -.02" result="ga"/>'
  + '<feTurbulence type="fractalNoise" baseFrequency=".006" numOctaves="2" seed="9" result="m"/>'
  + '<feColorMatrix in="m" type="matrix" values="0 0 0 0 .5  0 0 0 0 .5  0 0 0 0 .48  0 0 0 .06 0" result="ma"/>'
  + '<feMerge><feMergeNode in="ma"/><feMergeNode in="ga"/></feMerge></filter>';

function page(fonts, body, size = PAGE, editable = false) {
  // Plex ships as two subsets (latin, latin-ext) so names like Szczyrk-Białka, Kőszeg or Sinaia-Ștefan keep
  // Plex glyphs; Fondamento only ever sets roman numerals, so latin is enough.
  const css = face('IBM Plex Sans', fonts.plex, '100 700', LATIN)
    + (fonts.plexExt ? face('IBM Plex Sans', fonts.plexExt, '100 700', LATIN_EXT) : '')
    + face('Fondamento', fonts.fondamento, 400);
  const { w, h } = size;
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">`
    + `<defs><style>${css}</style>${GRAIN}</defs>`
    + `<rect width="${w}" height="${h}" fill="${PALETTE.paper}"/>`
    + `<g font-family="${PLEX}">${editable ? body : body.replace(EDIT_ATTRS, '')}</g>`
    + `<rect width="${w}" height="${h}" filter="url(#poster-grain)" style="mix-blend-mode:multiply" pointer-events="none"/>`
    + '</svg>';
}

function attribution(box) {
  const size = Math.min(9, box.w / (ATTRIBUTION.length * 0.53));
  return text(box.x, box.y + box.h / 2 + 0.35 * size, esc(ATTRIBUTION), { size, fill: GREY });
}

const LEGEND = [
  { label: 'Easy', stroke: PISTE_COLOURS.easy, width: 1.8, opacity: 0.9 },
  { label: 'Intermediate', stroke: PISTE_COLOURS.intermediate, width: 1.8, opacity: 0.9 },
  { label: 'Advanced', stroke: PISTE_COLOURS.advanced, width: 1.8, opacity: 0.9 },
  { label: 'Freeride or ungraded', stroke: PISTE_COLOURS.freeride, width: 1.1, opacity: 0.8 },
  { label: 'Lift', stroke: LIFT_LAYER.stroke, width: +LIFT_LAYER.width, opacity: +LIFT_LAYER.opacity, dash: LIFT_LAYER.dash },
];
const YOURS = [
  { label: 'Your runs', stroke: PALETTE.klein, width: TRACK_RUN_WIDTH, opacity: 0.9 },
  { label: 'Your lifts', ...RIDE_LAYER },
];
// pistes: no map has your days; mixed: some do; tracks: all do, so every piste is grey.
const LEGENDS = {
  pistes: LEGEND, mixed: [...LEGEND, ...YOURS],
  tracks: [{ label: 'Pistes', ...TRACK_PISTES }, LEGEND[LEGEND.length - 1], ...YOURS],
};
function drawLegend(box, kind, texts) {
  const items = LEGENDS[kind].map(l => ({ ...l, key: `legend:${l.label}`, label: written(texts, `legend:${l.label}`) || l.label }));
  // words written longer than the row shrink all of them alike
  const marks = items.length * 52, words = items.reduce((sum, l) => sum + textW(l.label, 10.5, 0.52), 0);
  const cy = box.y + box.h / 2, size = 10.5 * Math.min(1, Math.max(0.5, (box.w - marks) / words));
  let x = box.x, out = '';
  for (const l of items) {
    out += `<path d="M${r2(x + 1)} ${r2(cy)}H${r2(x + 23)}" fill="none" stroke="${l.stroke}" stroke-width="${r2(l.width * LINE * 1.4)}"`
      + ` stroke-opacity="${l.opacity}" stroke-linecap="round"${l.dash ? ` stroke-dasharray="${scale(l.dash, LINE * 1.4)}"` : ''}/>`
      + text(x + 30, cy + 0.35 * size, esc(l.label), { size, fill: GREY, edit: { key: l.key, value: l.label } });
    x += 30 + textW(l.label, size, 0.52) + 22;
  }
  return out;
}

function maps(layout, band, panels, texts) {
  return (layout.band && band ? drawBand(layout.band, band, texts) : '')
    + layout.cells.map(c => drawPanel(c, panels[c.index], texts)).join('');
}

/** The full poster. stats: posterStats output { resorts, pisteKm, top }. band (with layout.band): one entry per
 *  slot, in panel order, { numeral, png?, paper?, name?, alt?, peakX? }; png (the ink) and paper (its silhouette,
 *  drawn under it) are image URLs, peakX the summit's column as a share of the print's width. panels: with your days
 *  on a map, numbers is its numbers line. legend: 'pistes', 'mixed' or 'tracks' (no, some or all maps have days).
 *  texts: the visitor's wording by key ('stats', 'legend:<label>', and per panel or band entry key 'summit:', 'sub:',
 *  'scale:'); names, numerals and map labels come rewritten in panels and band. editable: mark the texts for the editor. */
export function composePoster({ layout, title, stats, band, panels, fonts, legend = 'pistes', texts, editable }) {
  const t = fit(title, 46, layout.title.w, 24, 0.5);
  const own = written(texts, 'stats'), line = own || statsLine(stats), st = own ? fit(line, 14, layout.stats.w, 8) : { s: line, size: 14 };
  return page(fonts,
    text(layout.title.x, layout.title.y + layout.title.h - 14, esc(t.s), { size: r2(t.size), weight: 400, spacing: r2(-0.035 * t.size), edit: { key: 'title', value: title } })
    + text(layout.stats.x, layout.stats.y + 15, esc(st.s), { size: st.size, fill: GREY_DARK, edit: { key: 'stats', value: line } })
    + maps(layout, band, panels, texts)
    + drawLegend(layout.legend, legend, texts) + attribution(layout.attribution), layout.page, editable);
}

/** The maps alone (band and numbered maps), attributed; layoutMaps decides one or all. */
export function composeMaps({ layout, band, panels, fonts, texts, editable }) {
  const box = layout.attribution ?? layout.cells[0]?.attribution;
  return page(fonts, maps(layout, band, panels, texts) + (box ? attribution(box) : ''), layout.page, editable);
}
