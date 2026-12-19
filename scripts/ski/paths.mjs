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

// Standalone SVG of one panel's tracks. Paths are sorted so their order says nothing about when
// they were skied; strokes stay a constant screen width whatever size the image is drawn at.
export function tracksSvg({ w, h, runs, lifts, runWidth = 2.8, runOpacity = 0.3 }) {
  const paths = ds => [...ds].sort().map(d => `<path d="${d}"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">`
    + `<defs><filter id="ink" x="-2%" y="-2%" width="104%" height="104%">`
    + `<feTurbulence type="fractalNoise" baseFrequency=".6" numOctaves="2" seed="3" result="n"/>`
    + `<feDisplacementMap in="SourceGraphic" in2="n" scale="2.2" xChannelSelector="R" yChannelSelector="G" result="d"/>`
    + `<feGaussianBlur in="d" stdDeviation=".35" result="b"/>`
    + `<feTurbulence type="fractalNoise" baseFrequency=".05" numOctaves="2" seed="21" result="v"/>`
    + `<feColorMatrix in="v" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.1 1.45" result="va"/>`
    + `<feComposite in="b" in2="va" operator="in"/></filter>`
    + `<style>path{fill:none;vector-effect:non-scaling-stroke;stroke-linecap:round}`
    + `.lifts path{stroke:#9A9A95;stroke-width:1.25px;stroke-dasharray:.1 5;stroke-opacity:.75}`
    + `.runs path{stroke:#1237B0;stroke-width:${runWidth}px;stroke-opacity:${runOpacity};stroke-linejoin:round}</style></defs>`
    + `<g class="lifts">${paths(lifts)}</g>`
    + `<g filter="url(#ink)"><g class="runs">${paths(runs)}</g></g></svg>`;
}
