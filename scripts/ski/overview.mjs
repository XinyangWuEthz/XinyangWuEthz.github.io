// The overview map: one frame around every day, region numerals placed so they stay legible on a phone.

/** Bounding box of all points, padded by `pad` degrees, rounded outwards to 0.05°. */
export function overviewFrame(points, pad = { lon: 0.6, lat: 0.35 }) {
  let w = Infinity, e = -Infinity, south = Infinity, n = -Infinity; // a loop: too many points to spread
  for (const p of points) { w = Math.min(w, p.lon); e = Math.max(e, p.lon); south = Math.min(south, p.lat); n = Math.max(n, p.lat); }
  const down = v => Math.floor(v * 20 + 1e-9) / 20, up = v => Math.ceil(v * 20 - 1e-9) / 20;
  return { w: down(w - pad.lon), e: up(e + pad.lon), s: down(south - pad.lat), n: up(n + pad.lat) };
}

// Numeral label as drawn: Fondamento (13 px phone, 19 px desktop), ~0.62 em per character, centred on (x, y).
export function numeralBox(p, pxPerUnit, fontPx = 13) {
  const half = (p.numeral.length * fontPx * 0.62 + 6) / 2 / pxPerUnit, halfH = (fontPx * 0.7) / pxPerUnit;
  return { x0: p.x - half, x1: p.x + half, y0: p.y - halfH, y1: p.y + halfH };
}

const hits = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
// Offsets in phone px: on the spot, then rings of 8 directions further out.
const OFFSETS = [[0, 0], ...[14, 24, 34].flatMap(r => [[0, -1], [1, 0], [0, 1], [-1, 0], [0.7, -0.7], [0.7, 0.7], [-0.7, 0.7], [-0.7, -0.7]].map(([a, b]) => [a * r, b * r]))];

/** Places each region's numeral near (x, y) without covering earlier numerals or `avoid` boxes. */
export function placeNumerals(regions, frame, pxPerUnit, avoid = [], fontPx = 13) {
  const taken = [...avoid];
  return regions.map(r => {
    let best = null;
    for (const [dx, dy] of OFFSETS) {
      const p = { ...r, x: r.x + dx / pxPerUnit, y: r.y + dy / pxPerUnit };
      const b = numeralBox(p, pxPerUnit, fontPx);
      if (b.x0 < 0 || b.y0 < 0 || b.x1 > frame.w || b.y1 > frame.h || taken.some(t => hits(b, t))) continue;
      best = { p, b }; break;
    }
    if (!best) best = { p: r, b: numeralBox(r, pxPerUnit, fontPx) }; // crowded beyond every ring: keep it on its region
    taken.push(best.b);
    return { ...best.p, x: Math.round(best.p.x * 10) / 10, y: Math.round(best.p.y * 10) / 10 };
  });
}
