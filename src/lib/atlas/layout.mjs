// Poster geometry: where the title, statistics, overview, numbered resort maps, legend and attribution go.
// Pure numbers in page units; compose draws into exactly these boxes.

export const PAGE = { w: 1000, h: 1414.2 };
export const MARGIN = 60;
export const CELL_GAP = 24;       // between neighbouring cells, both directions
export const CAPTION_H = 40;      // top of every cell: Fondamento numeral (~26) beside the name and country (~13)
export const ATTRIBUTION_H = 16;  // the attribution line (~10 units of text)
export const MIN_MAP_SIDE = 180;  // every map's longer side
export const OVERVIEW_MAX_SHARE = 0.32;

const TITLE_H = 64, STATS_H = 24, LEGEND_H = 22, FOOTER_GAP = 8, BLOCK_GAP = 28;
const MIN_OVERVIEW_SCALE = 0.3;

const r2 = v => Math.round(v * 100) / 100;
const box = (x, y, w, h) => ({ x: r2(x), y: r2(y), w: r2(w), h: r2(h) });

const columnsFor = n => (n <= 1 ? 1 : n <= 4 ? 2 : 3);

// Cells in a grid inside [top, bottom]; each map keeps its aspect and sits left-aligned under the caption.
function grid(panels, indices, top, bottom, attribution) {
  const n = panels.length, cols = columnsFor(n), rows = Math.ceil(n / cols);
  const contentW = PAGE.w - 2 * MARGIN;
  const cw = (contentW - CELL_GAP * (cols - 1)) / cols;
  const rh = (bottom - top - CELL_GAP * (rows - 1)) / rows;
  const below = attribution ? ATTRIBUTION_H : 0;
  const availH = Math.max(0, rh - CAPTION_H - below);
  const cells = panels.map((p, i) => {
    const x = MARGIN + (i % cols) * (cw + CELL_GAP), y = top + Math.floor(i / cols) * (rh + CELL_GAP);
    const s = Math.min(cw / p.w, availH / p.h);
    const map = box(x, y + CAPTION_H, p.w * s, p.h * s);
    const cell = { index: indices[i], ...box(x, y, cw, rh), map };
    if (attribution) cell.attribution = box(x, map.y + map.h, cw, ATTRIBUTION_H);
    return cell;
  });
  const minSide = Math.min(...cells.map(c => Math.max(c.map.w, c.map.h)));
  return { cells, minSide };
}

// Full-size overview box (aspect kept, at most 32 % of the page height, at most the content width), scaled by s.
function overviewBox(overview, y, s) {
  const contentW = PAGE.w - 2 * MARGIN;
  const w = Math.min(contentW, OVERVIEW_MAX_SHARE * PAGE.h * overview.w / overview.h) * s;
  return box(MARGIN, y, w, w * overview.h / overview.w);
}

// The overview shrinks first: take the largest scale at which every map still reaches the minimum.
function arrange(panels, indices, overview, top, bottom, attribution) {
  if (!overview || overview.mode === 'none') return { ...grid(panels, indices, top, bottom, attribution), overview: undefined };
  let best;
  for (let s = 1; s >= MIN_OVERVIEW_SCALE - 1e-9; s -= 0.025) {
    const ob = overviewBox(overview, top, s);
    const g = grid(panels, indices, ob.y + ob.h + BLOCK_GAP, bottom, attribution);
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
  const { cells, overview: ob } = arrange(panels, panels.map((_, i) => i), overview, top, legend.y - BLOCK_GAP, false);
  const out = { page: { ...PAGE }, title, stats };
  if (ob) out.overview = ob;
  return { ...out, cells, legend, attribution };
}

// Maps-only page: same page size, no title/statistics/legend, an attribution line under every map.
// With `only` the overview is dropped and that one panel gets the whole content area.
export function layoutMaps({ panels, overview, only }) {
  const single = only !== undefined && only !== null;
  const use = single ? [panels[only]] : panels, indices = single ? [only] : panels.map((_, i) => i);
  const { cells, overview: ob } = arrange(use, indices, single ? undefined : overview, MARGIN, PAGE.h - MARGIN, true);
  const out = { page: { ...PAGE } };
  if (ob) out.overview = ob;
  return { ...out, cells };
}
