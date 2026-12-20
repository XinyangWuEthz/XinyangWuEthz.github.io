// The ridge print for one poster panel: the pure half of the worker's 'summit'
// and 'ridge' jobs (worker.mjs adds the PNGs). Tiles arrive as a Map of
// 'z/x/y' → Terrarium RGBA bytes, as in the terrain job.
import { tilesFor, summitGrid } from '../terrain.mjs';
import { ridgeView, engrave, boxZoom, boxSummit, summitColumn } from '../ridge.mjs';
import { PALETTE } from '../style.mjs';

const RIDGE_Z = 12, MARGIN = 1000;
const fromMap = tiles => (tx, ty, z) => tiles.get(`${z}/${tx}/${ty}`) ?? null;

/** The width a choice draws at: a hand-set view's own, else ridgeView's 6000 m. */
export const ridgeWidth = choice => (choice.source === 'view' ? choice.view.width : 6000);

/** z12 tiles covering summit ± (width + 1000) m: everything the ridge job's grid reads. */
export function ridgeTiles({ lat, lon }, width = 6000) {
  const m = width + MARGIN, dLat = m / 110574, dLon = m / (111320 * Math.cos(lat * Math.PI / 180));
  return tilesFor({ w: lon - dLon, e: lon + dLon, s: lat - dLat, n: lat + dLat }, RIDGE_Z);
}

/** Summit rule 3 from the box's tiles at z = boxZoom(box): { lat, lon } or null. */
export function summitFromTiles(box, z, tiles) {
  if (z !== boxZoom(box)) throw new Error(`summit tiles must be at z${boxZoom(box)}, got z${z}`);
  return boxSummit(box, fromMap(tiles));
}

/**
 * choice: chooseSummit's result; summit: its resolved { lat, lon } (the view's,
 * the peak's, or a 'summit' job's). → { ink, silhouette, paper, w, h, name, alt,
 * peakX, view } or null when the terrain is missing. paper: the alpha laid under
 * the ink so a nearer print hides the one behind, as on the Atlas: the
 * silhouette, but clear where it reaches below the terrain's near edge (no ink
 * there, so paper would only whiten the print behind). peakX: the summit's
 * column as a share of w.
 * The grid has radius = width, as the Atlas build draws a hand-set view.
 * Terrarium tiles carry bathymetry: the seabed is drawn as sea level (negative
 * samples become 0), so a summit by a fjord or the coast is framed over the
 * water, not over the sea floor. A missing tile (NaN) stays missing terrain.
 */
export function ridgeFromTiles({ choice, summit, seed, tiles, scale = 1 }) {
  const width = ridgeWidth(choice);
  const get = fromMap(tiles), grid = summitGrid(summit, width, (tx, ty) => get(tx, ty, RIDGE_Z), RIDGE_Z);
  for (let k = 0; k < grid.data.length; k++) if (grid.data[k] < 0) grid.data[k] = 0;   // NaN < 0 is false
  const view = ridgeView({ summit: choice, grid, width, seed });
  if (!view) return null;
  const { ink, silhouette, voids, width: w, height: h } = engrave(view, { scale });
  const paper = silhouette.map((a, k) => (voids[k] ? 0 : a));
  return { ink, silhouette, paper, w, h, name: view.name, alt: view.alt, peakX: (summitColumn(scale) + 0.5) / w, view };
}

const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
function tint(alpha, [r, g, b]) {
  const rgba = new Uint8ClampedArray(alpha.length * 4);
  for (let k = 0; k < alpha.length; k++) rgba.set([r, g, b, alpha[k]], 4 * k);
  return rgba;
}
const INK = rgb(PALETTE.ink), PAPER = rgb(PALETTE.paper);

/** One alpha byte per pixel → RGBA in PALETTE.ink, for browserPng. */
export const inkRgba = ink => tint(ink, INK);
/** The silhouette → RGBA in PALETTE.paper: the paper under a print, which hides the prints behind it. */
export const paperRgba = silhouette => tint(silhouette, PAPER);
