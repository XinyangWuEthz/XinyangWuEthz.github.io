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

const TITLE_H = 56, STATS_H = 44, LEGEND_H = 22, FOOTER_GAP = 8, BLOCK_GAP = 28;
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
  // Keep maps in a row aligned. Only rows with personal records need the extra line of figures.
  const withStats = CAPTION_H + 22;
  const captions = Array.from({ length: rows }, (_, r) =>
    panels.slice(r * cols, (r + 1) * cols).some(p => p.hasDays) ? withStats : CAPTION_H);
  const sizes = Hm => panels.map(p => { const s = Math.min(cw / p.w, Hm / p.h); return { w: p.w * s, h: p.h * s }; });
  const rowHeights = sz => Array.from({ length: rows }, (_, r) =>
    captions[r] + below + Math.max(...sz.slice(r * cols, r * cols + cols).map(m => m.h)));
  const total = Hm => rowHeights(sizes(Hm)).reduce((a, h) => a + h, 0) + CELL_GAP * (rows - 1);
  let lo = 0, hi = avail;
  for (let k = 0; k < 40; k++) { const mid = (lo + hi) / 2; if (total(mid) <= avail) lo = mid; else hi = mid; }
  const sz = sizes(lo), rh = rowHeights(sz);
  let y = top + Math.max(0, (avail - total(lo)) / 2);
  const rowY = rh.map(h => { const v = y; y += h + CELL_GAP; return v; });
  const cells = panels.map((panel, i) => {
    // a part-filled last row is centred as a group (its cells keep the column width and gap)
    const r = Math.floor(i / cols), inRow = Math.min(cols, n - r * cols);
    const x = MARGIN + (cols - inRow) * (cw + CELL_GAP) / 2 + (i % cols) * (cw + CELL_GAP);
    const map = box(x + (cw - sz[i].w) / 2, rowY[r] + captions[r], sz[i].w, sz[i].h);
    const cell = { index: indices[i], ...box(x, rowY[r], cw, rh[r]), map };
    if (panel.hasDays) {
      const width = Math.min(cw, Math.max(260, map.w));
      cell.caption = box(x + (cw - width) / 2, rowY[r], width, captions[r]);
    }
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
export function layoutBand({ count, page = PAGE, y, scale = 1, margin = MARGIN, labelH = BAND_LABEL_H, numeralH = BAND_NUMERAL_H }) {
  const contentW = page.w - 2 * margin;
  const w0 = Math.min(contentW / count * BAND_OVERLAP, contentW);
  const step0 = count > 1 ? (contentW - w0) / (count - 1) : 0;
  const maxSlotH = BAND_MAX_SHARE * page.h - labelH - numeralH;
  const k = Math.min(1, maxSlotH / (w0 / 2)) * scale;
  const w = w0 * k, step = step0 * k, span = w + step * (count - 1);
  const x0 = (page.w - span) / 2, top = y + labelH;
  const slots = Array.from({ length: count }, (_, i) => box(x0 + i * step, top, w, w / 2));
  return { ...box(margin, y, contentW, labelH + w / 2 + numeralH), slots };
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

// The central engraving sits behind its neighbours. Its feathered edges
// can bleed off the sheet, while every summit remains inside.
function atlasBand(count, frame, y, maxW = 704, scale = 1) {
  const w = Math.min(maxW, 2 * frame.w / count), centre = Math.floor(count / 2);
  const height = w / 2 + 80 * scale;
  // Keep the feathered prints touching, even on a wide sheet with only two summits.
  const pitch = Math.min(frame.w / count, w * (scale === 1 ? 0.72 : 0.61));
  const mid = (frame.x ?? 0) + frame.w / 2;
  const slots = Array.from({ length: count }, (_, i) => {
    const size = w * (i === centre ? 1 : i % 2 ? 0.92 : i < centre ? 0.83 : 0.78);
    const x = mid + (i - (count - 1) / 2) * pitch;
    return box(x - size / 2, y + height - size / 2 - (i === centre ? 20 * scale : 0), size, size / 2);
  });
  return { ...box(frame.x ?? 0, y, frame.w, height), slots, scale, pitch };
}

// The phone poster is read at about 390 px across. Give two or three maps a full row
// apiece, with the caption beside the drawing. Larger collections share rows.
function phonePoster(panels, band, page) {
  const n = panels.length, margin = 48, width = page.w - 2 * margin;
  const atlas = page.design === 'atlas';
  const title = atlas ? box(margin, 37, width, 140) : box(margin, 44, width, 102);
  const y = title.y + title.h + 10;
  const ridge = !band?.count ? undefined : atlas ? atlasBand(band.count, page, y)
    : layoutBand({ count: band.count, page, y, margin: 0, labelH: n <= 3 ? 34 : 0, numeralH: n <= 3 ? 0 : 40 });
  const above = ridge ?? title;
  const stats = box(margin, above.y + above.h + 8, width, atlas ? 69 : 108);
  const attribution = box(margin, page.h - 105, width, 70);
  const legend = box(margin, attribution.y - 76, width, 64);
  const top = stats.y + stats.h, bottom = legend.y - 10;
  const cols = n <= 3 ? 1 : n <= 6 ? 2 : 3;
  const side = n === 2 || n === 3;
  const cells = posterCells(panels, box(margin, top, width, bottom - top), cols, {
    captionH: n === 1 ? 132 : cols === 2 ? 88 : 80, beside: side ? (atlas ? 0.56 : 0.47) : 0,
    alternate: atlas, inset: atlas ? 0 : 8,
  });
  return { phone: true, design: page.design, page: { w: page.w, h: page.h }, title, stats, band: ridge, cells, legend, attribution,
    cramped: cells.some(c => Math.max(c.map.w, c.map.h) < MIN_MAP_SIDE) };
}

// Rows share the available height. The last row is centred when it is short.
// A sideways caption reserves a fraction of the row, a stacked one a fixed height.
function posterCells(panels, area, cols, { captionH, beside, alternate, inset = 0 }) {
  const n = panels.length, rows = Math.ceil(n / cols);
  const cw = (area.w - (cols - 1) * CELL_GAP) / cols;
  // Neighbouring rows share a rounded edge, even when their heights are fractional.
  const rowY = row => r2(area.y + row * area.h / rows);
  return panels.map((p, i) => {
    const row = Math.floor(i / cols), count = Math.min(cols, n - row * cols);
    const x = area.x + (cols - count) * (cw + CELL_GAP) / 2 + i % cols * (cw + CELL_GAP);
    const y = rowY(row), ch = rowY(row + 1) - y;
    const reverse = alternate && beside && i % 2 === 1;
    const captionW = beside ? cw * beside : cw;
    const caption = box(reverse ? x + cw - captionW : x, y, captionW, beside ? ch : captionH);
    const space = beside ? box(reverse ? x : x + captionW, y + inset, cw - captionW, ch - 2 * inset)
      : box(x, y + captionH, cw, ch - captionH - 12);
    const s = Math.min(space.w / p.w, space.h / p.h);
    const map = box(space.x + (space.w - p.w * s) / 2, space.y + (space.h - p.h * s) / 2, p.w * s, p.h * s);
    const cell = { index: i, ...box(x, y, cw, ch), caption, map };
    if (alternate && beside) {
      // The next drawing is on the other side. Let the relief taper into
      // that gap and the outer margin, stopping at the summary and key.
      const outer = Math.max(0, x - 24);
      const above = row ? ch * 0.24 : 0, below = row < rows - 1 ? ch * 0.24 : 0;
      cell.relief = box(space.x - (reverse ? outer : 0), y - above, space.w + outer, ch + above + below);
    }
    return cell;
  });
}

// Portrait plates alternate two or three routes. On a wide sheet the same
// routes form a single row. A lone map gets the whole right-hand page height.
function printAtlas(panels, band, page) {
  const n = panels.length, { w, h } = page, wide = w > h;
  const margin = 48, width = w - 2 * margin;
  const attribution = box(margin, h - 59, width, 22);
  const legend = box(margin, attribution.y - 36, width, 32);
  const bottom = legend.y - 10;
  const single = wide && n === 1 && band?.count;
  const masthead = wide && n >= 4 && band?.count;
  const side = !wide && (n === 2 || n === 3);
  const cols = wide ? (n <= 3 ? n : Math.ceil(n / 2)) : n <= 3 ? 1 : n === 4 ? 2 : 3;
  const captionH = n <= 3 ? 92 : cols <= 3 ? 80 : 70;
  let title, ridge, stats, area;
  if (single) {
    const left = width * 0.43, mid = (margin + bottom) / 2;
    title = box(margin, mid - left / 4 - 125, left, 100);
    ridge = atlasBand(1, title, title.y + title.h + 12, left, 0.72);
    stats = box(margin, ridge.y + ridge.h + 4, left, 50);
    area = box(margin + left + CELL_GAP, margin, width - left - CELL_GAP, bottom - margin);
  } else if (masthead) {
    // With several rows, set the panorama alongside the title to free space for maps.
    const left = width * 0.39;
    const frame = { x: margin + left + CELL_GAP, w: width - left - CELL_GAP };
    ridge = atlasBand(band.count, frame, 35, 342, 0.63);
    title = box(margin, Math.max(24, ridge.y + ridge.h / 2 - 67), left, 90);
    stats = box(margin, title.y + title.h, left, 43);
    const top = Math.max(ridge.y + ridge.h, stats.y + stats.h) + 16;
    area = box(margin, top, width, bottom - top);
  } else {
    title = box(margin, 34, width, wide ? 90 : 106);
    const maxW = wide ? 510 : n <= 3 ? 0.41 * h : 438;
    if (band?.count) ridge = atlasBand(band.count, page, title.y + title.h + 8, maxW, 0.72);
    const above = ridge ?? title;
    stats = box(margin, above.y + above.h + 3, width, 54);
    const top = stats.y + stats.h + (side ? 0 : 12);
    // Bring the caption and its map closer together when three short rows
    // would otherwise leave a broad gutter down the middle of the plate.
    const span = side ? Math.min(width, 340 + 1.7 * (bottom - top) / n) : width;
    area = box((w - span) / 2, top, span, bottom - top);
  }
  const cells = posterCells(panels, area, cols, { captionH, beside: side ? 0.52 : 0, alternate: true, inset: 6 });
  return { design: 'atlas', page: { w, h }, title, stats, band: ridge, cells, legend, attribution,
    cramped: cells.some(c => Math.max(c.map.w, c.map.h) < MIN_MAP_SIDE) };
}

/** band: { count } (one print per panel) or undefined for none. page: { w, h } in units (default the A2 portrait
 *  PAGE). cramped: the smallest map's longer side is under MIN_MAP_SIDE (many maps on a landscape sheet). */
export function layoutPoster({ panels, band, page = PAGE }) {
  if (page.id === 'phone') return phonePoster(panels, band, page);
  if (page.design === 'atlas') return printAtlas(panels, band, page);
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
