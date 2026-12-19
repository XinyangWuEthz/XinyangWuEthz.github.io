// Point list -> SVG path data, rounded to 0.1 unit, near-duplicate points dropped.
const r1 = v => Math.round(v * 10) / 10 + 0;

export function toPathD(points, minStep = 0.8) {
  const kept = [];
  points.forEach((p, k) => {
    const last = kept[kept.length - 1];
    const isLast = k === points.length - 1;
    if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) >= minStep || (isLast && kept.length)) kept.push(p);
  });
  if (kept.length < 2) return '';
  return kept.map((p, k) => `${k ? 'L' : 'M'}${r1(p[0])} ${r1(p[1])}`).join('');
}

