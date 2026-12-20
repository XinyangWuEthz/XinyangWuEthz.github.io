// Poster geometry: where the title, statistics, overview, numbered resort maps, legend and attribution go.
// Pure numbers in page units; compose draws into exactly these boxes.

export const PAGE = { w: 1000, h: 1414.2 };
export const MARGIN = 60;
export const CELL_GAP = 24;       // between neighbouring cells, both directions
export const CAPTION_H = 40;      // top of every cell: Fondamento numeral (~26) beside the name and country (~13)
export const ATTRIBUTION_H = 16;  // the attribution line (~10 units of text)
export const ATTRIBUTION_MIN_W = 520; // ~100 characters at 10-unit type
export const MIN_MAP_SIDE = 180;  // every map's longer side
export const OVERVIEW_MAX_SHARE = 0.22; // of the page height; the resort maps get the rest

const TITLE_H = 64, STATS_H = 24, LEGEND_H = 22, FOOTER_GAP = 8, BLOCK_GAP = 28;
const MIN_OVERVIEW_SCALE = 0.3;
const MAX_BLANK = 0.35;   // share of the map block's height the rows may leave empty

const r2 = v => Math.round(v * 100) / 100;
const box = (x, y, w, h) => ({ x: r2(x), y: r2(y), w: r2(w), h: r2(h) });

const maxColumns = n => Math.min(n, 3);

// One column count: maps share a height limit Hm (found by bisection so the rows just fit), each map
// keeps its aspect and is centred in its cell, each row is as tall as its tallest map plus the caption,
// every row is centred horizontally and the block of rows vertically in [top, bottom].
function gridWith(cols, panels, indices, top, bottom, below) {
  const n = panels.length, rows = Math.ceil(n / cols);
  const cw = (PAGE.w - 2 * MARGIN - CELL_GAP * (cols - 1)) / cols;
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
    if (below) cell.attribution = box(MARGIN, map.y + map.h, PAGE.w - 2 * MARGIN, ATTRIBUTION_H);
    return cell;
  });
  const smallest = Math.min(...sz.map(m => m.w * m.h));
  return { cells, smallest, minSide: Math.min(...sz.map(m => Math.max(m.w, m.h))), fills: avail - total(lo) <= MAX_BLANK * avail };
}

// The column count in 1..min(n, 3) whose smallest map is largest (ties: fewer columns), among the counts whose
// rows leave at most MAX_BLANK of the height empty (wide maps in many columns can leave half the page blank);
// when no count fills that much, the largest smallest map regardless.
function grid(panels, indices, top, bottom, below) {
  const all = Array.from({ length: maxColumns(panels.length) }, (_, k) => gridWith(k + 1, panels, indices, top, bottom, below));
  const pool = all.some(g => g.fills) ? all.filter(g => g.fills) : all;
  return pool.reduce((best, g) => (g.smallest > best.smallest * 1.0001 ? g : best));
}

// Full-size overview box (aspect kept, at most OVERVIEW_MAX_SHARE of the page height, at most the content width),
// scaled by s and centred horizontally.
function overviewBox(overview, y, s) {
  const contentW = PAGE.w - 2 * MARGIN;
  const w = Math.min(contentW, OVERVIEW_MAX_SHARE * PAGE.h * overview.w / overview.h) * s;
  return box((PAGE.w - w) / 2, y, w, w * overview.h / overview.w);
}

// The overview shrinks first: take the largest scale at which every map still reaches the minimum.
function arrange(panels, indices, overview, top, bottom, below) {
  if (!overview || overview.mode === 'none') return { ...grid(panels, indices, top, bottom, below), overview: undefined };
  let best;
  for (let s = 1; s >= MIN_OVERVIEW_SCALE - 1e-9; s -= 0.025) {
    const ob = overviewBox(overview, top, s);
    const g = grid(panels, indices, ob.y + ob.h + BLOCK_GAP, bottom, below);
    best = { ...g, overview: ob };
    if (g.minSide >= MIN_MAP_SIDE) break;
  }
  return best;
}

export function layoutPoster({ panels, overview }) {
  const contentW = PAGE.w - 2 * MARGIN, bottom = PAGE.h - MARGIN;
  const attribution = box(MARGIN, bottom - ATTRIBUTION_H, contentW, ATTRIBUTION_H);
  const legend = box(MARGIN, attribution.y - FOOTER_GAP - LEGEND_H, contentW, LEGEND_H);
  const title = box(MARGIN, MARGIN, contentW, TITLE_H);
  const stats = box(MARGIN, title.y + title.h + 6, contentW, STATS_H);
  const top = stats.y + stats.h + BLOCK_GAP;
  const { cells, overview: ob } = arrange(panels, panels.map((_, i) => i), overview, top, legend.y - BLOCK_GAP, 0);
  const out = { page: { ...PAGE }, title, stats };
  if (ob) out.overview = ob;
  return { ...out, cells, legend, attribution };
}

// One map on its own page: the map as large as it would be on the poster page's content area (aspect kept),
// its caption above and its attribution line (at least ATTRIBUTION_MIN_W wide) directly under it, and the page
// cut to that block plus the margins. A wide map gets a landscape page instead of a mostly blank portrait one.
function singleMap(p, index) {
  const s = Math.min((PAGE.w - 2 * MARGIN) / p.w, (PAGE.h - 2 * MARGIN - CAPTION_H - ATTRIBUTION_H) / p.h);
  const mw = p.w * s, mh = p.h * s, cw = Math.max(mw, ATTRIBUTION_MIN_W);
  const map = box(MARGIN + (cw - mw) / 2, MARGIN + CAPTION_H, mw, mh);
  const attribution = box(MARGIN, map.y + map.h, cw, ATTRIBUTION_H);
  const cell = { index, ...box(MARGIN, MARGIN, cw, CAPTION_H + map.h + ATTRIBUTION_H), map, attribution };
  return { page: { w: r2(cw + 2 * MARGIN), h: r2(attribution.y + attribution.h + MARGIN) }, cells: [cell] };
}

// Maps-only page: no title/statistics/legend. Without `only` the poster's page size, with one attribution line
// at the bottom margin; with `only` the overview is dropped and that one panel gets a page of its own size
// (singleMap).
export function layoutMaps({ panels, overview, only }) {
  if (only !== undefined && only !== null) return singleMap(panels[only], only);
  const contentW = PAGE.w - 2 * MARGIN;
  const attribution = box(MARGIN, PAGE.h - MARGIN - ATTRIBUTION_H, contentW, ATTRIBUTION_H);
  const { cells, overview: ob } = arrange(panels, panels.map((_, i) => i), overview, MARGIN, attribution.y - BLOCK_GAP, 0);
  const out = { page: { ...PAGE } };
  if (ob) out.overview = ob;
  out.cells = cells;
  out.attribution = attribution;
  return out;
}
