// Peak and resort label placement: pick a few high, well-spaced peaks and give each label a side that fits.
import { M_PER_UNIT } from './style.mjs';

// Rough phone label box in map units: 12 px Plex at ~0.56 em per character, 9 px symbol, 4 px gap,
// as RegionMap draws it. side: 'r' label right of the symbol, 'l' left of it, 'b' centred below,
// 'br' / 'bl' below and running right / left from the symbol; 't' / 'tr' / 'tl' the same above it
// (hand-set only: labelSide and placeLabels never pick them).
const CHAR_PX = 12 * 0.56;
const WIDE = /[\u1100-\u115f\u2e80-\u9fff\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6]/g;
/** A text's length in letters of `em` width: Chinese, Japanese and Korean ones take a full em each. */
export const letters = (s, em = 0.56) => s.length + (s.match(WIDE)?.length ?? 0) * (1 / em - 1);
export function labelBox(mark, pxPerUnit, side) {
  const u = px => px / pxPerUnit;
  const textPx = letters(mark.name) * CHAR_PX;
  if (side[0] === 'b' || side[0] === 't') {
    // below / above the symbol: centred, starting at it (…r) or ending at it (…l)
    const x0 = side.length === 1 ? mark.x - u(textPx / 2) : side[1] === 'r' ? mark.x - u(5) : mark.x + u(5) - u(textPx);
    if (side[0] === 't') return { x0, x1: x0 + u(textPx), y0: mark.y - u(5 + 3 + 14), y1: mark.y };
    const y0 = mark.y - u(4);
    return { x0, x1: x0 + u(textPx), y0, y1: y0 + u(9 + 3 + 14) };
  }
  const wPx = 13 + textPx, pad = u(5);
  const x0 = side === 'l' ? mark.x + pad - u(wPx) : mark.x - pad;
  return { x0, x1: x0 + u(wPx), y0: mark.y - u(7), y1: mark.y + u(7) };
}

/** First side whose label box stays inside the panel, or null when none does. */
export function labelSide(mark, frame, pxPerUnit) {
  for (const side of ['r', 'l', 'b', 'br', 'bl']) {
    const b = labelBox(mark, pxPerUnit, side);
    if (b.x0 >= 0 && b.x1 <= frame.w && b.y0 >= 0 && b.y1 <= frame.h) return side;
  }
  return null;
}

const hits = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

export function pickPeaks(candidates, frame, { max = 4, inset = 60, minSpacing = 3000 / M_PER_UNIT, avoid = [], avoidBoxes = [], pxPerUnit } = {}) {
  const taken = pxPerUnit ? [...avoidBoxes, ...avoid.map(m => labelBox(m, pxPerUnit, m.side ?? labelSide(m, frame, pxPerUnit) ?? 'b'))] : [];
  const inside = candidates.filter(p => p.x >= inset && p.x <= frame.w - inset && p.y >= inset && p.y <= frame.h - inset);
  const kept = [];
  for (const p of [...inside].sort((a, b) => b.alt - a.alt)) {
    if (kept.length >= max) break;
    if (!kept.every(q => Math.hypot(p.x - q.x, p.y - q.y) >= minSpacing)) continue;
    if (!pxPerUnit) { kept.push(p); continue; }
    const side = labelSide(p, frame, pxPerUnit);
    if (!side) continue;
    const b = labelBox(p, pxPerUnit, side);
    if (taken.some(t => hits(b, t))) continue;
    taken.push(b);
    kept.push({ ...p, side });
  }
  return kept;
}

/** Always-on labels for a set of dots: each takes the first side that fits in the frame and covers
 * no other dot and no earlier label; marks with no such side get side null (shown on hover only). */
export function placeLabels(marks, frame, pxPerUnit, dotPx = 4) {
  const d = dotPx / pxPerUnit;
  const dots = marks.map(m => ({ x0: m.x - d, x1: m.x + d, y0: m.y - d, y1: m.y + d }));
  const taken = [];
  return marks.map((m, k) => {
    for (const side of ['r', 'l', 'b', 'br', 'bl']) {
      const b = labelBox(m, pxPerUnit, side);
      if (b.x0 < 0 || b.y0 < 0 || b.x1 > frame.w || b.y1 > frame.h) continue;
      if (taken.some(t => hits(b, t)) || dots.some((t, j) => j !== k && hits(b, t))) continue;
      taken.push(b);
      return { ...m, side };
    }
    return { ...m, side: null };
  });
}
