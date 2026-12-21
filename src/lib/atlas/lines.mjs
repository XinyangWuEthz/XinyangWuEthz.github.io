// Line layers (ski tracks, pistes, lifts) as one standalone SVG over a map's terrain.
import { PALETTE } from './style.mjs';

// Hand-drawn look: displaced, slightly blurred strokes whose ink thins out in patches.
const INK_FILTER = `<filter id="ink" x="-2%" y="-2%" width="104%" height="104%">`
  + `<feTurbulence type="fractalNoise" baseFrequency=".6" numOctaves="2" seed="3" result="n"/>`
  + `<feDisplacementMap in="SourceGraphic" in2="n" scale="2.2" xChannelSelector="R" yChannelSelector="G" result="d"/>`
  + `<feGaussianBlur in="d" stdDeviation=".35" result="b"/>`
  + `<feTurbulence type="fractalNoise" baseFrequency=".05" numOctaves="2" seed="21" result="v"/>`
  + `<feColorMatrix in="v" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.1 1.45" result="va"/>`
  + `<feComposite in="b" in2="va" operator="in"/></filter>`;

// The Atlas lift style: dotted grey. Width and opacity are strings so they print as they always have.
export const LIFT_LAYER = { name: 'lifts', stroke: PALETTE.lift, width: '1.25', dash: '.1 5', opacity: '.75' };
export const runLayer = (width = 2.8, opacity = 0.3) => ({ name: 'runs', stroke: PALETTE.klein, width, opacity, linejoin: 'round', ink: true });

// layers: { name, paths: string[], stroke, width, opacity, dash?, linejoin?, ink? }[], drawn in order.
// Width is in screen pixels or a CSS length. Paths are sorted so their order says
// nothing about when they were skied. Consecutive inked layers share one filter.
export function linesSvg({ w, h, layers }) {
  const width = value => Number.isFinite(Number(value)) ? `${value}px` : value;
  const rule = l => `.${l.name} path{stroke:${l.stroke};stroke-width:${width(l.width)}`
    + (l.dash ? `;stroke-dasharray:${l.dash}` : '') + `;stroke-opacity:${l.opacity}`
    + (l.linejoin ? `;stroke-linejoin:${l.linejoin}` : '') + '}';
  const group = l => `<g class="${l.name}">${[...l.paths].sort().map(d => `<path d="${d}"/>`).join('')}</g>`;
  let body = '';
  for (let k = 0; k < layers.length; k++) {
    if (!layers[k].ink) { body += group(layers[k]); continue; }
    let inked = '';
    for (; k < layers.length && layers[k].ink; k++) inked += group(layers[k]);
    k--;
    body += `<g filter="url(#ink)">${inked}</g>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">`
    + `<defs>${layers.some(l => l.ink) ? INK_FILTER : ''}`
    + `<style>path{fill:none;vector-effect:non-scaling-stroke;stroke-linecap:round}${layers.map(rule).join('')}</style></defs>`
    + `${body}</svg>`;
}

// The Atlas tracks: dotted lifts under inked runs.
export function tracksSvg({ w, h, runs, lifts, runWidth, runOpacity }) {
  return linesSvg({ w, h, layers: [{ ...LIFT_LAYER, paths: lifts }, { ...runLayer(runWidth, runOpacity), paths: runs }] });
}
