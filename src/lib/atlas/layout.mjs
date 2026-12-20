// Poster geometry: where the title, statistics, ridge band, numbered resort maps, legend and attribution go.
// Pure numbers in page units; compose draws into exactly these boxes.

export const PAGE = { w: 1000, h: 1414.2 };
export const MARGIN = 60;
export const CELL_GAP = 24;       // between neighbouring cells, both directions
export const CAPTION_H = 40;      // top of every cell: Fondamento numeral (~26) beside the name and country (~13)
export const ATTRIBUTION_H = 16;  // the attribution line (~10 units of text)
export const ATTRIBUTION_MIN_W = 520; // ~100 characters at 10-unit type
export const MIN_MAP_SIDE = 180;  // every map's longer side
export const BAND_MAX_SHARE = 0.22;  // of the page height, labels and numerals included; the resort maps get the rest
export const BAND_OVERLAP = 1.35;    // slot width = content width / count × this, so neighbours overlap at their faded sides
export const MIN_BAND_SCALE = 0.3;   // the band shrinks down to this before any map falls below MIN_MAP_SIDE
export const BAND_LABEL_H = 16;      // above the prints: "Name 4 478" (~11 units of text)
export const BAND_NUMERAL_H = 22;    // under the prints: the Fondamento numeral (~16 units)

const TITLE_H = 64, STATS_H = 24, LEGEND_H = 22, FOOTER_GAP = 8, BLOCK_GAP = 28;
const MAX_BLANK = 0.35;   // share of the map block's height the rows may leave empty

const r2 = v => Math.round(v * 100) / 100;
const box = (x, y, w, h) => ({ x: r2(x), y: r2(y), w: r2(w), h: r2(h) });

// Landscape sheets take a fourth column.
const maxColumns = (n, page) => Math.min(n, page.w > page.h ? 4 : 3);

// One column count: maps share a height limit Hm (found by bisection so the rows just fit), each map
// keeps its aspect and is centred in its cell, each row is as tall as its tallest map plus the caption,
// every row is centred horizontally and the block of rows vertically in [top, bottom].
function gridWith(cols, panels, indices, top, bottom, below, page) {
  const n = panels.length, rows = Math.ceil(n / cols);
  const cw = (page.w - 2 * MARGIN - CELL_GAP * (cols - 1)) / cols;
  const avail = bottom - top;
  const sizes = Hm => panels.map(p => { const s = Math.min(cw / p.w, Hm / p.h); return { w: p.w * s, h: p.h * s }; });
  const rowHeights = sz => Array.from({ length: rows }, (_, r) =>
    CAPTION_H + below + Math.max(...sz.slice(r * cols, r * cols + cols).map(m => m.h)));
  const total = Hm => rowHeights(sizes(Hm)).reduce((a, h) => a + h, 0) + CELL_GAP * (rows - 1);
  let lo = 0, hi = avail;
  for (let k = 0; k < 40; k++) { const mid = (lo + hi) / 2; if (total(mid) <= avail) lo = mid; else hi = mid; }
  const sz = sizes(lo), rh = rowHeights(sz);
  let y = top + Math.max(0, (avail - total(lo)) / 2);
  const rowY = rh.map(h => { const v = y; y += h + CELL_GAP; return v; });
  const cells = panels.map((_, i) => {
    // a part-filled last row is centred as a group (its cells keep the column width and gap)
    const r = Math.floor(i / cols), inRow = Math.min(cols, n - r * cols);
    const x = MARGIN + (cols - inRow) * (cw + CELL_GAP) / 2 + (i % cols) * (cw + CELL_GAP);
    const map = box(x + (cw - sz[i].w) / 2, rowY[r] + CAPTION_H, sz[i].w, sz[i].h);
    const cell = { index: indices[i], ...box(x, rowY[r], cw, rh[r]), map };
    if (below) cell.attribution = box(MARGIN, map.y + map.h, page.w - 2 * MARGIN, ATTRIBUTION_H);
    return cell;
  });
  const smallest = Math.min(...sz.map(m => m.w * m.h));
  return { cells, smallest, minSide: Math.min(...sz.map(m => Math.max(m.w, m.h))), fills: avail - total(lo) <= MAX_BLANK * avail };
}

// The column count in 1..min(n, 3) whose smallest map is largest (ties: fewer columns), among the counts whose
// rows leave at most MAX_BLANK of the height empty (wide maps in many columns can leave half the page blank);
// when no count fills that much, the largest smallest map regardless.
function grid(panels, indices, top, bottom, below, page) {
  const all = Array.from({ length: maxColumns(panels.length, page) }, (_, k) => gridWith(k + 1, panels, indices, top, bottom, below, page));
  const pool = all.some(g => g.fills) ? all.filter(g => g.fills) : all;
  return pool.reduce((best, g) => (g.smallest > best.smallest * 1.0001 ? g : best));
}

/**
 * The ridge band at y on `page`: a label strip, a row of 2:1 print slots and a numeral strip, spanning the
 * content width. Each slot is min(content / count × BAND_OVERLAP, content) wide (one print gets the content
 * width, more overlap their neighbours), the group spans the content width and is centred; the whole band is
 * scaled down (aspect kept, still centred) until it is at most BAND_MAX_SHARE of the page height, then by `scale`.
 */
export function layoutBand({ count, page = PAGE, y, scale = 1 }) {
  const contentW = page.w - 2 * MARGIN;
  const w0 = Math.min(contentW / count * BAND_OVERLAP, contentW);
  const step0 = count > 1 ? (contentW - w0) / (count - 1) : 0;
  const maxSlotH = BAND_MAX_SHARE * page.h - BAND_LABEL_H - BAND_NUMERAL_H;
  const k = Math.min(1, maxSlotH / (w0 / 2)) * scale;
  const w = w0 * k, step = step0 * k, span = w + step * (count - 1);
  const x0 = (page.w - span) / 2, top = y + BAND_LABEL_H;
  const slots = Array.from({ length: count }, (_, i) => box(x0 + i * step, top, w, w / 2));
  return { ...box(MARGIN, y, contentW, BAND_LABEL_H + w / 2 + BAND_NUMERAL_H), slots };
}

// The band shrinks first: take the largest scale at which every map still reaches the minimum.
function arrange(panels, indices, band, top, bottom, below, page) {
  if (!band?.count) return { ...grid(panels, indices, top, bottom, below, page), band: undefined };
  let best;
  for (let s = 1; s >= MIN_BAND_SCALE - 1e-9; s -= 0.025) {
    const b = layoutBand({ count: band.count, page, y: top, scale: s });
    const g = grid(panels, indices, b.y + b.h + BLOCK_GAP, bottom, below, page);
    best = { ...g, band: b };
    if (g.minSide >= MIN_MAP_SIDE) break;
  }
  return best;
}

/** band: { count } (one print per panel) or undefined for none. page: { w, h } in units (default the A2 portrait
 *  PAGE). cramped: the smallest map's longer side is under MIN_MAP_SIDE (many maps on a landscape sheet). */
export function layoutPoster({ panels, band, page = PAGE }) {
  const contentW = page.w - 2 * MARGIN, bottom = page.h - MARGIN;
  const attribution = box(MARGIN, bottom - ATTRIBUTION_H, contentW, ATTRIBUTION_H);
  const legend = box(MARGIN, attribution.y - FOOTER_GAP - LEGEND_H, contentW, LEGEND_H);
  const title = box(MARGIN, MARGIN, contentW, TITLE_H);
  const stats = box(MARGIN, title.y + title.h + 6, contentW, STATS_H);
  const top = stats.y + stats.h + BLOCK_GAP;
  const { cells, band: bb, minSide } = arrange(panels, panels.map((_, i) => i), band, top, legend.y - BLOCK_GAP, 0, page);
  const out = { page: { w: page.w, h: page.h }, title, stats };
  if (bb) out.band = bb;
  return { ...out, cells, legend, attribution, cramped: minSide < MIN_MAP_SIDE };
}

// One map on the chosen sheet: as large as fits the content area (aspect kept), its caption above and its
// attribution line (at least ATTRIBUTION_MIN_W wide) directly under it, the block centred on the page.
function singleMap(p, index, page) {
  const s = Math.min((page.w - 2 * MARGIN) / p.w, (page.h - 2 * MARGIN - CAPTION_H - ATTRIBUTION_H) / p.h);
  const mw = p.w * s, mh = p.h * s, cw = Math.max(mw, ATTRIBUTION_MIN_W), ch = CAPTION_H + mh + ATTRIBUTION_H;
  const x = (page.w - cw) / 2, y = (page.h - ch) / 2;
  const map = box(x + (cw - mw) / 2, y + CAPTION_H, mw, mh);
  const attribution = box(x, map.y + map.h, cw, ATTRIBUTION_H);
  const cell = { index, ...box(x, y, cw, ch), map, attribution };
  return { page: { w: page.w, h: page.h }, cells: [cell], cramped: false };
}

// Maps-only page: no title/statistics/legend. Without `only` all panels, with one attribution line at the bottom
// margin; with `only` there is no band and that one panel sits on the sheet alone (singleMap).
export function layoutMaps({ panels, band, only, page = PAGE }) {
  if (only !== undefined && only !== null) return singleMap(panels[only], only, page);
  const contentW = page.w - 2 * MARGIN;
  const attribution = box(MARGIN, page.h - MARGIN - ATTRIBUTION_H, contentW, ATTRIBUTION_H);
  const { cells, band: bb, minSide } = arrange(panels, panels.map((_, i) => i), band, MARGIN, attribution.y - BLOCK_GAP, 0, page);
  const out = { page: { w: page.w, h: page.h } };
  if (bb) out.band = bb;
  out.cells = cells;
  out.attribution = attribution;
  out.cramped = minSide < MIN_MAP_SIDE;
  return out;
}
