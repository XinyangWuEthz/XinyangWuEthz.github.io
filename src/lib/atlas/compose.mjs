// The poster as one self-contained SVG: paper and grain, the ridge band of engraved prints, nested terrain and line
// maps, resort dots and peaks with labels, Fondamento numerals, scale bars, title, statistics, legend and
// attribution, fonts embedded.
// Draws into the boxes of layoutPoster / layoutMaps, on the layout's page (1000 × 1414.2 page units for the poster
// and all maps; a single map's page is cut to that map).
import { PALETTE, PISTE_COLOURS } from './style.mjs';
import { LIFT_LAYER } from './lines.mjs';
import { labelBox, labelSide, letters, placeLabels } from './labels.mjs';
import { PAGE } from './layout.mjs';
import { TRACK_PISTES, RIDE_LAYER, TRACK_RUN_WIDTH, amounts } from './tracks.mjs';

// The Atlas colophon's terrain credit after the OSM / OpenSkiMap credit (src/pages/ski.astro).
export const ATTRIBUTION = '© OpenStreetMap contributors (ODbL) · OpenSkiMap · Contours and mountain relief from AWS Terrain Tiles '
  + '(Mapzen), built from SRTM, EU-DEM (produced using Copernicus data) and other public sources';

// Secondary greys of the Atlas page: captions and keys, list text, scale labels.
const GREY = '#6e6f6b', GREY_DARK = '#454641';
const PLEX = "'IBM Plex Sans', sans-serif", FONDAMENTO = 'Fondamento, serif';
const LINE = 0.6;   // page units per Atlas screen pixel for every stroke width (Atlas maps are drawn ~1 px per unit)
const LABEL = 11;   // label type, page units; labelBox models 12 px type, so its geometry scales by LABEL / 12
const CAPTION = { numeral: 26, name: 13.5, country: 9.5 };
const STATS_WEIGHT = { title: 350, name: 400 };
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
function inlineLineStyles(svg, f, trackScale = 1) {
  let base = [];
  const layers = new Map();
  for (const [, css] of svg.matchAll(/<style>([\s\S]*?)<\/style>/g)) {
    for (const [, selector, decls] of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
      const sel = selector.trim(), layer = sel.match(/^\.([\w-]+) path$/);
      if (sel === 'path') base = declarations(decls, f);
      else if (layer) {
        const isTrack = layer[1] === 'runs' || layer[1] === 'rides';
        layers.set(layer[1], declarations(decls, isTrack ? f * trackScale : f));
      }
      else throw new Error(`compose: cannot inline the line style "${sel}"`);
    }
  }
  return svg.replace(/<style>[\s\S]*?<\/style>/g, '').replace('<defs></defs>', '')
    .replace(/<g class="([\w-]+)">/g, (_, name) => {
      const attrs = new Map([...base, ...(layers.get(name) ?? [])]);
      return `<g${[...attrs].map(([k, v]) => ` ${k}="${esc(v)}"`).join('')}>`;
    });
}

// Replace the standalone SVG's root tag to fill the box, optionally using a closer view.
function nest(svg, box, view) {
  const root = svg.match(/^<svg[^>]*>/)?.[0];
  const viewBox = view ? [view.x, view.y, view.w, view.h].map(r3).join(' ') : root?.match(/viewBox="([^"]+)"/)?.[1];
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

// Like the Atlas region statistics: a tracked label above the figure and a quieter unit on its baseline.
// Fit long distances and descents as a whole, including the gap before the unit.
function metric(x, y, width, [label, value, unit], { size, labelSize, offset, anchor, edit }) {
  const em = textW(value, 1, 0.6) + (unit ? 0.14 + textW(unit, 0.6, 0.9) : 0);
  const font = Math.min(size, width / em);
  const small = Math.min(labelSize, width / (label.length * 0.73));
  const suffix = unit ? `<tspan dx="${r2(font * 0.14)}" font-size="${r2(font * 0.6)}" fill="${GREY}">${unit}</tspan>` : '';
  return text(x, y, label, { size: small, fill: GREY, spacing: r2(small * 0.09), anchor, edit })
    + text(x, y + offset, esc(value) + suffix, { size: font, weight: 400, anchor, edit });
}

const resortFigures = ({ resorts, pisteKm, top }) => [
  [resorts === 1 ? 'RESORT' : 'RESORTS', fmt(resorts)], ['PISTES', fmt(pisteKm), 'km'], ['HIGHEST POINT', fmt(top), 'm'],
];

// A custom summary replaces the whole set of figures. Clearing it restores the live totals.
function resortStats(b, stats, texts) {
  const own = written(texts, 'stats'), edit = { key: 'stats', value: own || statsLine(stats) };
  if (own) {
    const line = fit(own, 14, b.w, 8);
    return text(b.x, b.y + b.h / 2 + line.size * 0.35, esc(line.s), { size: line.size, fill: GREY_DARK, edit });
  }
  const w = Math.min(b.w, 440), y = b.y + 14;
  const style = { size: 22, labelSize: 10.5, offset: 24, edit };
  const [count, pistes, highest] = resortFigures(stats);
  return `<g><desc>${esc(statsLine(stats))}</desc>`
    + metric(b.x, y, w * 0.2, count, style)
    + metric(b.x + w * 0.25, y, w * 0.3, pistes, style)
    + metric(b.x + w * 0.59, y, w * 0.41, highest, style)
    + '</g>';
}

// One quiet line below each resort. Preserve all digits when a narrow column
// has to accommodate a full season or several thousand metres of descent.
function dayLine(x, y, w, panel, texts, size, anchor) {
  const key = `day:${panel.key}`, own = written(texts, key);
  if (own) {
    const fitted = phoneFit(own, size, w, size * 0.65);
    return text(x, y, esc(fitted.s), { size: fitted.size, fill: GREY_DARK, anchor, edit: { key, value: own } });
  }
  const { totals } = panel;
  const { km, m } = amounts(totals);
  const compact = w / size < 14;
  const days = compact ? `${totals.days}d` : `${totals.days} ${totals.days === 1 ? 'day' : 'days'}`;
  const line = `${days} · ${km} km · ↓${compact ? '' : ' '}${m} m`;
  const em = Array.from(line).reduce((sum, c) => sum + (/[ ·.\u2009]/.test(c) ? 0.3 : /[m↓]/.test(c) ? 0.9 : 0.6), 0);
  return text(x, y, line, { size: Math.min(size, w / em), fill: GREY_DARK, anchor, edit: { key, value: line } });
}

const nameEdit = panel => ({ key: panel.nameKey, value: panel.name });
const numeralWidth = (numeral, size) => textW(numeral, size, /^[IVX]+$/.test(numeral) ? 0.5 : 0.7);
const subtitle = (panel, texts, country = (panel.country ?? '').toUpperCase()) => {
  const key = `sub:${panel.key}`;
  return { key, value: written(texts, key) || country };
};

function dayCaption({ x, y, w }, panel, texts) {
  const indent = numeralWidth(panel.numeral, 26) + 8;
  const name = fit(panel.name, 17, w - indent, 10), sub = subtitle(panel, texts);
  const country = fit(sub.value, 10, w - indent, COUNTRY_MIN, 0.7);
  return text(x, y + 26, esc(panel.numeral), { size: 26, family: FONDAMENTO, edit: numeralEdit(panel) })
    + text(x + indent, y + 14, esc(name.s), { size: name.size, weight: STATS_WEIGHT.name, edit: nameEdit(panel) })
    + text(x + indent, y + 28, esc(country.s), { size: country.size, fill: GREY, spacing: r2(country.size * 0.08), edit: sub })
    + dayLine(x + indent, y + 49, w - indent, panel, texts, 14);
}

function caption(cell, panel, texts, nameWeight) {
  if (panel.totals && cell.caption) return dayCaption(cell.caption, panel, texts);
  const m = cell.map, gap = 8, numW = numeralWidth(panel.numeral, CAPTION.numeral);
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
    + text(x0 + numW + gap, cell.y + 15, esc(name.s), { size: name.size, weight: nameWeight, edit: nameEdit(panel) })
    + (country ? text(x0 + numW + gap, cell.y + 29.5, esc(ctry.s), { size: ctry.size, fill: GREY, spacing: r2(ctry.size * 0.08), edit: { key, value: country } }) : '');
}

// Fit the runs and rides together so even a short track reads on a small map.
function trackView({ w, h, focus }, fill) {
  if (!focus) return;
  const { left, right, top, bottom } = focus;
  const share = Math.min(1, Math.max(0.5, (right - left) / w / fill, (bottom - top) / h / fill));
  const start = (mid, length) => Math.max(0, Math.min(length * (1 - share), mid - length * share / 2));
  return { x: start((left + right) / 2, w), y: start((top + bottom) / 2, h), w: w * share, h: h * share };
}

// A close view can cut away the terrain's original feathered border. Soften
// just the relief at the new edges, keeping the routes sharp all the way out.
function featherTerrain(id, { x, y, w, h }, terrain, wide) {
  const bounds = `x="${x}" y="${y}" width="${w}" height="${h}"`;
  // A slightly asymmetric curve keeps the wide relief free of straight
  // borders. Feather each axis in proportion to the available space.
  const edge = wide
    ? `<filter id="${id}-edge" filterUnits="userSpaceOnUse" ${bounds}><feGaussianBlur stdDeviation="${r2(w * 0.047)} ${r2(h * 0.047)}"/></filter>`
    : `<radialGradient id="${id}-edge"><stop offset=".56" stop-color="white"/><stop offset="1" stop-color="white" stop-opacity="0"/></radialGradient>`;
  const shape = wide
    ? `<g filter="url(#${id}-edge)"><path transform="translate(${x} ${y}) scale(${w} ${h})" fill="white" `
      + 'd="M.46 .1 C.74 .08 .91 .18 .9 .47 S.77 .88 .55 .9 S.09 .83 .1 .53 S.18 .12 .46 .1Z"/></g>'
    : `<rect ${bounds} fill="url(#${id}-edge)"/>`;
  return `<defs>${edge}<mask id="${id}-relief" maskUnits="userSpaceOnUse" ${bounds}>${shape}</mask></defs>`
    + `<g mask="url(#${id}-relief)">${terrain}</g>`;
}

function panelTerrain(id, { map, relief }, source, view, stroke) {
  const wide = Boolean(view && relief);
  const box = wide ? relief : map;
  // Project the wider paper area back into map units. The terrain and
  // tracks must agree at every point, including on rounded page dimensions.
  if (wide) {
    const dx = view.w / map.w, dy = view.h / map.h;
    view = { x: view.x + (box.x - map.x) * dx, y: view.y + (box.y - map.y) * dy, w: box.w * dx, h: box.h * dy };
    if (source.includes('id="wide"')) source = source.replace('mask="url(#fade)"', 'mask="url(#wide)"');
  }
  const terrain = nest(printTerrain(scopeIds(source, `${id}t`), stroke), box, view);
  return view ? featherTerrain(id, box, terrain, wide) : terrain;
}

function drawPanel(cell, panel, texts, { phone, design, title }) {
  const atlas = design === 'atlas';
  const m = cell.map, id = `poster-p${cell.index}`;
  const view = (phone || atlas) && trackView(panel, phone && atlas ? 0.85 : 0.76);
  const scale = m.w / (view?.w ?? panel.w);
  const contour = phone ? (atlas ? 1.3 : 1.1) : atlas ? 0.83 : LINE;
  const terrain = panelTerrain(id, cell, panel.terrainSvg, view, contour / scale);
  const line = phone ? (panel.tracked ? 1.2 : 1.6) : atlas ? 0.85 : LINE;
  const lines = nest(inlineLineStyles(scopeIds(panel.linesSvg, `${id}l`), line / scale, atlas ? 1.13 : phone ? 1.4 : 1), m, view);
  const map = terrain + lines;
  if (phone) return map;
  // Marks and the scale bar stay in the route's frame.
  const frame = !view ? panel : {
    key: panel.key, w: view.w, h: view.h, mPerUnit: panel.mPerUnit,
    marks: (panel.marks ?? []).map(p => ({ ...p, x: p.x - view.x, y: p.y - view.y }))
      .filter(p => p.x >= 0 && p.y >= 0 && p.x <= view.w && p.y <= view.h),
  };
  const { svg, taken } = marksAndLabels(m, frame);
  return map + svg + (frame.mPerUnit ? scaleBar(m, frame, taken, texts) : '')
    + (atlas ? '' : caption(cell, panel, texts, title ? STATS_WEIGHT.name : 500));
}

// ---- ridge band ----------------------------------------------------------------------------------------
const BAND_NUMERAL = 16;
// The numeral under a mountain and the one by its map are one text.
const numeralEdit = ({ key, numeral }) => ({ key: `numeral:${key}`, value: numeral });
const numeralUnder = (x, y, entry) => text(x, y, esc(entry.numeral), { size: BAND_NUMERAL, family: FONDAMENTO, anchor: 'middle', halo: 3, edit: numeralEdit(entry) });
const altText = alt => (alt === undefined || alt === null || alt === '' ? ''
  : Number.isFinite(Number(alt)) ? fmt(Math.round(Number(alt))) : String(alt));

function summit(entry, texts) {
  const key = `summit:${entry.key}`, own = written(texts, key);
  const label = own ? splitHeight(own) : entry;
  const name = label.name ? String(label.name) : '', alt = altText(label.alt);
  return { name, alt, edit: { key, value: nameAndHeight(name, alt) } };
}

// The summit label above a print, centred on its summit column and kept inside the band; at most one slot pitch
// wide (shrunk, then the name cut) so neighbours' labels do not run into each other.
function bandLabel(band, slot, pitch, entry, texts) {
  const { name, alt, edit } = summit(entry, texts);
  if (!name && !alt) return '';
  const maxW = Math.min(pitch, band.w);
  let size = LABEL, shown = name;
  if (peakLabelW(shown, alt, size) > maxW) size = Math.max(8, size * maxW / peakLabelW(shown, alt, size));
  while (shown && peakLabelW(shown, alt, size) > maxW) shown = shown.length > 2 ? `${shown.slice(0, -2).trimEnd()}…` : '';
  const w = peakLabelW(shown, alt, size);
  const peakX = Number.isFinite(entry.peakX) ? entry.peakX : 0.5;
  const x = Math.min(Math.max(slot.x + peakX * slot.w, band.x + w / 2), band.x + band.w - w / 2);
  return peakLabel(x, slot.y - 4, esc(shown), esc(alt), { size, anchor: 'middle', halo: 3, edit });
}

function engraving(s, e) {
  if (!e?.png) return '';
  const image = href => `<image x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" xlink:href="${esc(href)}"/>`;
  return (e.paper ? image(e.paper) : '') + image(e.png);
}

// Prints in panel order, each later one over the earlier (the PNGs are transparent, their sides faded); then the
// labels and numerals over all of them. A slot without a print keeps its numeral.
function drawBand(band, entries, texts, phone = false) {
  const slots = band.slots, pitch = slots.length > 1 ? slots[1].x - slots[0].x : band.w;
  let prints = '', marks = '';
  slots.forEach((s, i) => {
    const e = entries?.[i];
    if (!e) return;
    // The paper first, so this mountain hides the slots before it where they overlap; then its ink.
    prints += engraving(s, e);
    if (phone) {
      const x = s.x + s.w / 2;
      if (slots.length <= 3 && e.png) {
        const { name, alt, edit } = summit(e, texts);
        const label = phoneFit(name, 24, pitch - (alt ? 85 : 0) - 14, 19);
        marks += peakLabel(x, s.y - 10, esc(label.s), esc(alt), { size: label.size, anchor: 'middle', edit });
      } else if (slots.length > 3 && e.numeral) {
        marks += text(x, s.y + s.h + 29, esc(e.numeral), { size: 28, family: FONDAMENTO, anchor: 'middle', edit: numeralEdit(e) });
      }
      return;
    }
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
  // Plex includes Latin Extended so names like Kőszeg keep their accents.
  // Fondamento only sets roman numerals.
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

function attribution(box, center = false) {
  const size = Math.min(9, box.w / (ATTRIBUTION.length * 0.53));
  return text(box.x + (center ? box.w / 2 : 0), box.y + box.h / 2 + 0.35 * size,
    esc(ATTRIBUTION), { size, fill: GREY, anchor: center ? 'middle' : undefined });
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
const legendItems = (kind, texts) => LEGENDS[kind].map(item => {
  const key = `legend:${item.label}`;
  return { ...item, key, label: written(texts, key) || item.label };
});

function drawLegend(box, kind, texts, center = false) {
  const items = legendItems(kind, texts);
  // words written longer than the row shrink all of them alike
  const max = center ? 12.5 : 10.5, marks = items.length * 52 - 22, words = items.reduce((sum, l) => sum + textW(l.label, max, 0.52), 0);
  const cy = box.y + box.h / 2, size = max * Math.min(1, (box.w - marks) / words);
  const width = marks + words * size / max;
  let x = box.x + (center ? (box.w - width) / 2 : 0), out = '';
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
    + layout.cells.map(c => drawPanel(c, panels[c.index], texts, layout)).join('');
}

// ---- Atlas plates and phone posters --------------------------------------------------------------------
const rule = d => `<path d="${d}" fill="none" stroke="#C7C6BE" stroke-width="1.6"/>`;
const centred = { anchor: 'middle' };

// Approximate Plex advances in em. At phone sizes a flat character count often
// cuts a name unnecessarily, or lets wide capitals run into the next column.
const phoneEm = c => /[ijlI., ·\s]/.test(c) ? 0.3 : /[MWmw]/.test(c) ? 0.91
  : /[A-Z]/.test(c) ? 0.69 : c.codePointAt(0) >= 0x2e80 ? 1 : 0.56;
const phoneWidth = s => Array.from(s).reduce((sum, c) => sum + phoneEm(c), 0);
function phoneFit(s, size, width, min) {
  const letters = Array.from(s);
  let length = phoneWidth(s);
  if (length * min <= width) return { s, size: Math.min(size, width / length) };
  while (letters.length && (length + 1) * min > width) length -= phoneEm(letters.pop());
  return { s: letters.join('').trimEnd() + '…', size: min };
}

// Allow a second line for long place names and titles before abbreviating.
function phoneName(name, width, size, min) {
  const one = phoneFit(name, size, width, min);
  const spaces = [...name.matchAll(/\s+/g)].map(m => m.index);
  if (one.s === name || !spaces.length) return { lines: [one.s], size: one.size };
  const mid = name.length / 2;
  const split = spaces.reduce((a, b) => Math.abs(a - mid) < Math.abs(b - mid) ? a : b);
  const lines = [name.slice(0, split), name.slice(split).trimStart()].map(s => phoneFit(s, size, width, min));
  return { lines: lines.map(l => l.s), size: Math.min(...lines.map(l => l.size)) };
}

function phoneTitle(b, title) {
  const { lines, size } = phoneName(title, b.w, 64, 46);
  const font = lines.length > 1 ? 46 : size;
  return lines.map((line, i) => text(b.x + b.w / 2, b.y + b.h / 2 + font * 0.34 + (i - (lines.length - 1) / 2) * 51,
    esc(line), { ...centred, size: font, weight: STATS_WEIGHT.title, spacing: -1.7, edit: { key: 'title', value: title } })).join('');
}

function summary(b, stats, panels, skiDays, atlas, phone, texts) {
  let items;
  if (skiDays) {
    const km = panels.reduce((sum, p) => sum + p.totals.km, 0);
    const descent = panels.reduce((sum, p) => sum + p.totals.m, 0);
    items = [[skiDays === 1 ? 'SKI DAY' : 'SKI DAYS', fmt(skiDays)],
      ['DISTANCE', fmt(Math.round(km * 10) / 10), 'km'], ['DESCENT', fmt(Math.round(descent / 100) * 100), 'm']];
  } else {
    items = resortFigures(stats);
  }
  const [[, days], [, km], [, descent]] = items;
  const own = written(texts, 'stats');
  const line = own || (skiDays ? `${days} ski ${skiDays === 1 ? 'day' : 'days'} · ${km} km skied · ${descent} m descent` : statsLine(stats));
  const edit = { key: 'stats', value: line };
  if (atlas || own) {
    const { size } = phoneFit(line, phone ? 29 : 18, b.w, 0);
    return text(b.x + b.w / 2, b.y + (atlas && phone ? 40 : b.h / 2 + 0.3 * size), esc(line), { ...centred, size, fill: GREY_DARK, edit });
  }
  const w = b.w * 0.3, center = b.x + b.w / 2;
  const style = { size: 42, labelSize: 22, offset: 46, anchor: 'middle', edit };
  return items.map((item, i) => metric(center + w * (i - 1), b.y + 27, w - 16, item, style)).join('');
}

function atlasTitle(b, title, byline) {
  const x = b.x + b.w / 2, k = b.h / 140;
  let author = '';
  if (byline) {
    const name = byline.toUpperCase(), spacing = r2(Math.min(5 * k, b.w * 0.18 / name.length));
    const { size } = phoneFit(name, 21 * k, b.w - spacing * name.length, 0);
    author = text(x, b.y + 29 * k, esc(name), { ...centred, size, weight: 400, fill: GREY_DARK, spacing, edit: { key: 'byline', value: byline } });
  }
  const heading = phoneName(title, b.w, 60 * k, 42 * k);
  const two = heading.lines.length > 1, font = two ? 42 * k : heading.size;
  const centre = b.y + b.h / 2 + (byline ? 19 * k : 0);
  // The season sits on the same baseline as the place and edits as one title.
  const lineText = line => esc(line).replace(/ · \d{4}(?:\/\d{2}|–\d{4})?$/,
    `<tspan font-size="${r2(font * 0.76)}" fill="${GREY}" letter-spacing="0">$&</tspan>`);
  return author + heading.lines.map((line, i) => text(x, centre + 0.34 * font + (two ? (i - 0.5) * 46 * k : 0),
    lineText(line), { ...centred, weight: 400, size: font, spacing: r2(-0.022 * font), edit: { key: 'title', value: title } })).join('');
}

function atlasRidge({ slots, pitch, scale: k }, entries, texts) {
  // Paint from the back forward. Set the labels last, so no silhouette masks them.
  const order = slots.map((_, i) => i).sort((a, b) => slots[b].h - slots[a].h);
  const prints = order.map(i => engraving(slots[i], entries?.[i])).join('');
  return prints + slots.map((s, i) => {
    const e = entries?.[i];
    if (!e?.png) return '';
    const x = r2(s.x + s.w / 2), y = s.y;
    if (slots.length > 3) {
      const num = phoneFit(e.numeral, 26 * k, pitch - 10, 10 * k);
      return text(x, y - 12 * k, esc(num.s), { ...centred, family: FONDAMENTO, size: num.size, edit: numeralEdit(e) });
    }
    const { name, alt, edit } = summit(e, texts);
    const width = pitch - 24 * k;
    const suffix = alt ? 0.85 * phoneWidth(alt) + 0.3 : 0;
    const size = Math.min(23 * k, Math.max(16 * k, width / (phoneWidth(name) + suffix)), width / (1 + suffix));
    const label = phoneFit(name, size, width - suffix * size, size);
    return peakLabel(x, y - 13 * k, esc(label.s), esc(alt), { ...centred, size: label.size, edit });
  }).join('');
}

// Keep the numeral and the wording independently editable on the same centred line.
function numberedLine(x, y, width, numeral, wording, size, min, style, dot = false) {
  const prefix = numeral ? numeral.value + (dot ? ' ·' : '') : '';
  const gap = prefix && wording.value ? size * (dot ? 0.3 : 0.8) : 0;
  const length = prefix.length + wording.value.length;
  const spacing = Math.min(style.spacing || 0, width * 0.2 / Math.max(1, length));
  const available = width - gap - spacing * length;
  const font = Math.min(size, Math.max(min, available / (phoneWidth(prefix) + phoneWidth(wording.value))));
  const numWidth = phoneWidth(prefix) * font + prefix.length * spacing;
  const fitted = phoneFit(wording.value, font, available - phoneWidth(prefix) * font, font);
  const wordWidth = phoneWidth(fitted.s) * font + fitted.s.length * spacing;
  const attrs = { ...style, size: font, spacing: r2(spacing) };
  return (prefix ? text(x - (wordWidth + gap) / 2, y, esc(prefix), { ...attrs, family: FONDAMENTO, edit: numeral }) : '')
    + (wording.value ? text(x + (numWidth + gap) / 2, y, esc(fitted.s), { ...attrs, edit: wording }) : '');
}

// Scale the original atlas type together. The numeral sits to the left of the
// caption, and the entire group is centred alongside or above its own drawing.
function atlasCaption(cell, panel, count, phone, texts) {
  const { caption: b, map } = cell;
  const side = b.y + b.h > map.y + 0.02;
  const showDay = count > 1 && panel.totals;
  const k = phone ? (side || count === 1 ? 2.5 : count < 7 ? 1.95 : 1.75)
    : side ? 1.45 : Math.min(1.35, b.h / 52);
  const sub = subtitle(panel, texts);
  const numSize = CAPTION.numeral * k;
  const indent = count === 1 ? 0 : Math.min(b.w * 0.26, numeralWidth(panel.numeral, numSize) + 8 * k);
  const width = b.w - indent - 6 * k;
  const nameSize = CAPTION.name * k, infoSize = CAPTION.country * k;
  const heading = side ? phoneName(panel.name, width, nameSize, 11 * k)
    : phoneFit(panel.name, nameSize, width, 10 * k);
  const lines = heading.lines ?? [heading.s];
  const spacing = infoSize * 0.08;
  const country = phoneFit(sub.value, infoSize, width - Math.min(width * 0.2, spacing * sub.value.length), COUNTRY_MIN * k);
  const block = Math.max(...lines.map(s => phoneWidth(s) * heading.size),
    phoneWidth(country.s) * country.size + spacing * country.s.length, showDay ? 134 * k : 0);
  const x = b.x + (b.w + indent - Math.min(width, block)) / 2;
  const y = b.y + b.h / 2 - (showDay ? 10 : 2.5) * k - (lines.length - 1) * 8 * k;
  const last = y + (lines.length - 1) * 16 * k;
  const number = indent ? text(x - 8 * k, y + 12 * k, esc(panel.numeral), {
    size: Math.min(numSize, (indent - 8 * k) / phoneWidth(panel.numeral)), anchor: 'end',
    family: FONDAMENTO, edit: numeralEdit(panel),
  }) : '';
  return number + lines.map((line, i) => text(x, y + i * 16 * k, esc(line),
    { size: heading.size, weight: 500, edit: nameEdit(panel) })).join('')
    + text(x, last + 14 * k, esc(country.s), { size: country.size, fill: GREY, spacing: r2(spacing), edit: sub })
    + (showDay ? dayLine(x, last + 29 * k, Math.min(width, b.x + b.w - x), panel, texts, 10 * k) : '');
}

function phoneCaption(cell, panel, count, texts) {
  const b = cell.caption, { totals } = panel;
  const country = subtitle(panel, texts);
  if (count === 2 || count === 3) {
    const { lines, size } = phoneName(panel.name, b.w, 46, 36);
    const y = b.y + b.h / 2 - (lines.length - 1) * 26 + (totals ? 0 : 26);
    const indent = 23 + numeralWidth(panel.numeral, 32);
    const info = phoneFit(country.value, 23, b.w - indent - country.value.length * 1.6, 18);
    return text(b.x, y - 44, esc(panel.numeral), { size: 32, family: FONDAMENTO, edit: numeralEdit(panel) })
      + text(b.x + indent, y - 46, esc(info.s), { size: info.size, spacing: 1.6, fill: GREY, edit: country })
      + lines.map((line, i) => text(b.x, y + 14 + i * 52, esc(line), { size, weight: STATS_WEIGHT.name, spacing: -0.9, edit: nameEdit(panel) })).join('')
      + (totals ? dayLine(b.x, y + 60 + (lines.length - 1) * 52, b.w, panel, texts, 29) : '');
  }
  const single = count === 1, small = count >= 7, x = b.x + b.w / 2;
  // A single resort already has its figures in the main summary.
  const sub = phoneFit(country.value, single ? 25 : 21, b.w, 18);
  const subtitleY = b.y + (single ? 102 : small ? 64 : 71);
  const style = { ...centred, weight: STATS_WEIGHT.name };
  return numberedLine(x, b.y + (single ? 60 : 34), b.w, single ? null : numeralEdit(panel), nameEdit(panel),
    single ? 47 : small ? 30 : 34, single ? 34 : 24, style, true)
    + (!single && totals ? dayLine(x, subtitleY, b.w, panel, texts, small ? 22 : 26, 'middle')
      : text(x, subtitleY, esc(sub.s), { ...centred, size: sub.size, fill: GREY, edit: country }));
}

function phoneLegend(b, kind, texts) {
  const entries = legendItems(kind, texts);
  const rows = kind === 'mixed' ? [entries.slice(0, 3), entries.slice(3)] : [entries];
  return rows.map((row, i) => {
    const y = b.y + b.h * (i + 0.5) / rows.length;
    const words = row.reduce((sum, l) => sum + textW(l.label, 1, 0.5), 0);
    const size = Math.min(24, (b.w - row.length * 57 + 12) / words);
    const widths = row.map(l => 45 + textW(l.label, size, 0.5));
    const free = b.w - widths.reduce((s, v) => s + v, 0);
    const gap = Math.min(48, free / (row.length - 1));
    let x = b.x + (free - gap * (row.length - 1)) / 2;
    return row.map((l, j) => {
      const sample = `<path d="M${r2(x)} ${r2(y)}h32" stroke="${l.stroke}" stroke-width="${r2(l.width * 2.1)}" stroke-linecap="round"`
        + (l.dash ? ' stroke-dasharray=".1 10"' : '') + '/>';
      const label = text(x + 45, y + size * 0.34, esc(l.label), { size, fill: GREY_DARK, edit: { key: l.key, value: l.label } });
      x += widths[j] + gap;
      return sample + label;
    }).join('');
  }).join('');
}

function phoneCredits(b) {
  const lines = ATTRIBUTION.split(/ · (?=Contours and)| (?=EU-DEM)/);
  return lines.map((s, i) => text(b.x + b.w / 2, b.y + 17 + i * 22, esc(s), { ...centred, size: 18, fill: GREY })).join('');
}

function illustratedBody({ layout, title, byline, stats, band, panels, legend, skiDays, texts }) {
  const atlas = layout.design === 'atlas', { phone } = layout;
  const { x, w } = layout.stats;
  const divider = y => atlas ? '' : rule(`M${x} ${r2(y)}h${w}`);
  return (atlas ? atlasTitle(layout.title, title, byline) : phoneTitle(layout.title, title))
    + (!layout.band ? '' : atlas ? atlasRidge(layout.band, band, texts) : drawBand(layout.band, band, texts, true))
    + summary(layout.stats, stats, panels, skiDays, atlas, phone, texts)
    + layout.cells.map(c => (c.index === 0 || c.y !== layout.cells[c.index - 1].y ? divider(c.y) : '')
      + drawPanel(c, panels[c.index], texts, layout)).join('')
    + layout.cells.map(c => atlas ? atlasCaption(c, panels[c.index], panels.length, phone, texts)
      : phoneCaption(c, panels[c.index], panels.length, texts)).join('')
    + (phone ? divider(layout.legend.y - 10) + phoneLegend(layout.legend, legend, texts) + phoneCredits(layout.attribution)
      : drawLegend(layout.legend, legend, texts, true) + attribution(layout.attribution, true));
}

/** The full poster. stats: posterStats output { resorts, pisteKm, top }. band (with layout.band): one entry per
 *  slot, in panel order, { numeral, png?, paper?, name?, alt?, peakX? }; png (the ink) and paper (its silhouette,
 *  drawn under it) are image URLs, peakX the summit's column as a share of the print's width. panels: with your days
 *  on a map, numbers is its numbers line. legend: 'pistes', 'mixed' or 'tracks' (no, some or all maps have days).
 *  texts: the visitor's wording by key ('stats', 'legend:<label>', and per panel or band entry key 'summit:', 'sub:',
 *  'day:', 'scale:'); names, numerals and map labels come rewritten in panels and band. editable: mark the texts for the editor. */
export function composePoster({ layout, title, byline, stats, band, panels, fonts, legend = 'pistes', skiDays, texts, editable }) {
  if (layout.phone || layout.design === 'atlas') {
    return page(fonts, illustratedBody({ layout, title, byline, stats, band, panels, legend, skiDays, texts }), layout.page, editable);
  }
  const t = fit(title, 46, layout.title.w, 24, 0.5);
  return page(fonts,
    text(layout.title.x, layout.title.y + layout.title.h - 14, esc(t.s), { size: r2(t.size), weight: STATS_WEIGHT.title, spacing: r2(-0.035 * t.size), edit: { key: 'title', value: title } })
    + resortStats(layout.stats, stats, texts)
    + maps(layout, band, panels, texts)
    + drawLegend(layout.legend, legend, texts) + attribution(layout.attribution), layout.page, editable);
}

/** The maps alone (band and numbered maps), attributed; layoutMaps decides one or all. */
export function composeMaps({ layout, band, panels, fonts, texts, editable }) {
  const box = layout.attribution ?? layout.cells[0]?.attribution;
  return page(fonts, maps(layout, band, panels, texts) + (box ? attribution(box) : ''), layout.page, editable);
}
