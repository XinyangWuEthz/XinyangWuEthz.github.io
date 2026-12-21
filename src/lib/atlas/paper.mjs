// Paper sizes for the poster: a size id and an orientation give the page in units (short side always 1000, so type,
// margins and line weights keep their proportion to the sheet) and in millimetres (for JPG/PDF pixels and SVG size).
// The phone screen is a size in pixels instead: no millimetres, no dpi, always portrait, no PDF.
import { PAGE } from './layout.mjs';

const cm = (id, s, l) => ({ id, group: 'cm', label: `${s / 10} × ${l / 10} cm`, mm: [s, l] });
const inch = (id, s, l) => ({ id, group: 'in', label: `${s} × ${l} in`, mm: [s * 25.4, l * 25.4].map(v => Math.round(v * 10) / 10) });

export const PAPER_SIZES = [
  { id: 'A4', group: 'a', label: 'A4', mm: [210, 297] },
  { id: 'A3', group: 'a', label: 'A3', mm: [297, 420] },
  { id: 'A2', group: 'a', label: 'A2', mm: [420, 594] },
  { id: 'A1', group: 'a', label: 'A1', mm: [594, 841] },
  cm('30x40cm', 300, 400), cm('40x50cm', 400, 500), cm('50x70cm', 500, 700), cm('60x80cm', 600, 800),
  inch('11x14in', 11, 14), inch('16x20in', 16, 20), inch('18x24in', 18, 24), inch('24x36in', 24, 36),
  { id: 'phone', group: 'screen', label: 'Phone · 1080 × 1920', px: [1080, 1920] },
];

export const DEFAULT_PAPER = 'A2';

const sizeOf = id => {
  const size = PAPER_SIZES.find(p => p.id === id);
  if (!size) throw new Error(`paper: unknown size ${id}`);
  return size;
};

/** { w, h } in units (A sizes are exactly PAGE, √2), mm: { w, h } (the phone screen: px: { w, h }), id, orientation. */
export function pageFor(id, orientation = 'portrait', design) {
  const size = sizeOf(id), [s, l] = size.px ?? size.mm;
  const long = size.group === 'a' ? PAGE.h : Math.round(10000 * l / s) / 10;
  const style = design === 'atlas' ? { design } : {};
  if (size.px) return { w: 1000, h: long, px: { w: s, h: l }, id, orientation: 'portrait', ...style };
  const land = orientation === 'landscape';
  return {
    w: land ? long : 1000, h: land ? 1000 : long,
    mm: land ? { w: l, h: s } : { w: s, h: l },
    id, orientation: land ? 'landscape' : 'portrait', ...style,
  };
}

/** The download formats a page offers, the default first. */
export const formatsFor = page => (page.px ? ['jpg', 'svg'] : ['pdf', 'jpg', 'svg']);

const num = n => String(Math.round(n * 100) / 100);
const fmt = n => n.toLocaleString('en-US').replace(/,/g, '\u2009');   // thin-space thousands, as statsLine

/** "A2 · 42 × 59.4 cm", "50 × 70 cm", "18 × 24 in"; landscape gives the width first. */
export function sizeLabel(page) {
  const size = sizeOf(page.id), land = page.orientation === 'landscape';
  const [a, b] = size.label.match(/[\d.]+/g)?.map(Number) ?? [];
  if (size.group === 'a') return `${size.label} · ${num(page.mm.w / 10)} × ${num(page.mm.h / 10)} cm`;
  return `${land ? b : a} × ${land ? a : b} ${size.group}`;
}

export const printDpi = (longPx, page) => Math.round(longPx / (Math.max(page.mm.w, page.mm.h) / 25.4));

/** What the file will be at this size: pixels and dpi (with a warning below 150), or "vector" for SVG (px null). */
export function sharpnessLine(page, px) {
  if (page.px) return `${sizeOf(page.id).label} px`;
  if (!px) return `${sizeLabel(page)} · vector`;
  const dpi = printDpi(Math.max(px.width, px.height), page);
  return `${sizeLabel(page)} · ${fmt(px.width)} × ${fmt(px.height)} px · ${dpi} dpi${dpi < 150 ? ' · may look soft up close' : ''}`;
}

export const fileSuffix = page => `-${page.id}${page.orientation === 'landscape' ? '-landscape' : ''}`;
