import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VIEWS, project, sampleFloor, engrave, chooseSummit, ridgeView, boxSummit, boxZoom, seedFor } from '../../../src/lib/atlas/ridge.mjs';
import { summitGrid } from '../../../src/lib/atlas/terrain.mjs';
import { terrariumTiles } from './terrarium.mjs';

// A synthetic summit grid: f(east, north) in metres from the centre sample.
const M = 30, HALF = 221, SIDE = 2 * HALF + 1;
function grid(f) {
  const data = new Float32Array(SIDE * SIDE);
  for (let j = 0; j < SIDE; j++) for (let i = 0; i < SIDE; i++) data[j * SIDE + i] = f((i - HALF) * M, (HALF - j) * M);
  return { w: SIDE, h: SIDE, mPerUnit: M, data };
}
const compass = (east, north) => Math.atan2(east, north);
const cone = (east, north) => Math.max(1000, 4000 - 1.2 * Math.hypot(east, north));
const minOutline = view => Math.min(...engrave(view).outline);
const terrain = g => ridgeView({ summit: { source: 'terrain' }, grid: g, seed: 1 });

// The rule for a free view: the top edge is the summit plus 4 % of the relief,
// at least 40 m; relief = max(300, 0.85 × visible) unless that clips the top
// edge, then it grows in 15 % steps (at most 8) and one step fewer would clip.
// → steps.
const headroom = relief => Math.max(0.04 * relief, 40);
function checkRelief(g, view) {
  const visible = view.elevation - sampleFloor(project(g, 300 / g.mPerUnit, view.bearing).height, view.width);
  const base = Math.max(300, 0.85 * visible);
  const at = relief => ({ ...view, relief, peak: view.elevation + headroom(relief) });
  assert.equal(view.peak, view.elevation + headroom(view.relief));
  const steps = Math.round(Math.log(view.relief / base) / Math.log(1.15));
  assert.ok(steps >= 0 && steps <= 8, `steps ${steps}`);
  assert.ok(Math.abs(view.relief - base * 1.15 ** steps) < 1e-6 * base, `relief ${view.relief} from ${base}`);
  if (steps === 0) assert.equal(view.relief, base);
  if (steps > 0) assert.equal(minOutline(at(view.relief / 1.15)), 0, 'one step fewer still clips');
  if (steps < 8) assert.ok(minOutline(view) >= 1, `outline top ${minOutline(view)}`);
  return steps;
}

test('an asymmetric mountain is seen from its steep side', () => {
  // Steep towards the east (bearing 90), gentle everywhere else.
  const g = grid((east, north) => {
    const facing = Math.max(0, Math.cos(compass(east, north) - Math.PI / 2)) ** 6;
    return 3000 - Math.hypot(east, north) * (0.2 + 0.9 * facing);
  });
  const view = ridgeView({ summit: { source: 'terrain' }, grid: g, seed: 4 });
  // sampleFloor's box reaches farthest along its diagonals, so an oblique
  // view of the steep face can beat the head-on one; it still faces east.
  assert.ok(Math.abs(view.bearing - 90) <= 45, `bearing ${view.bearing}`);
  assert.equal(view.bearing % 22.5, 0);
  assert.equal(view.width, 6000);
  assert.equal(view.seed, 4);
  assert.equal(view.elevation, 3000);
  assert.equal(view.alt, 3000);
  assert.equal(view.name, null);
});

test('a tall narrow cone keeps 0.85 of its visible relief, its summit just below the top edge', () => {
  const g = grid(cone), view = terrain(g);
  assert.equal(checkRelief(g, view), 0);
  assert.equal(view.relief, 0.85 * 3000);
  assert.equal(view.peak, 4000 + 0.04 * 2550);
  // The summit column starts near the 4 % line (rock texture moves it a few rows).
  const row = engrave(view).outline[380];
  assert.ok(row >= 8 && row <= 22, `summit row ${row}`);
});

test('a higher spike beside the summit raises the relief until nothing is clipped', () => {
  // 1.5 km east of the summit (outside the 300 m refine), 200 m higher.
  const g = grid((e, n) => Math.max(cone(e, n), 4200 - 4 * Math.hypot(e - 1500, n)));
  const view = terrain(g);
  assert.equal(view.elevation, 4000);
  const steps = checkRelief(g, view);
  assert.ok(steps >= 1 && steps < 8, `steps ${steps}`);
});

test('a small hill starts at the 300 m minimum with 40 m of headroom, and ends unclipped', () => {
  // 200 m of relief: 0.85 × 200 < 300, and 4 % of 300 m is only 12 m: the
  // 40 m floor keeps the rock texture under the top edge.
  const hill = grid((e, n) => Math.max(1800, 2000 - 0.3 * Math.hypot(e, n)));
  const view = terrain(hill);
  const steps = checkRelief(hill, view);
  assert.ok(steps < 8, `steps ${steps}`);
  assert.equal(view.peak, 2000 + Math.max(40, 0.04 * view.relief));
  assert.ok(minOutline(view) >= 1, `outline top ${minOutline(view)}`);
});

test('a gentle hill ends unclipped: no column is cut flat by the top edge', () => {
  // Its back slope (0.12) is a little gentler than the 0.16 tilt, so the
  // ground behind the summit rises above it on the page. With the rock
  // texture that overshot 4 % of the relief even after the guard's 8 steps
  // (36.7 m); 40 m clears it.
  const gentle = grid((e, n) => Math.max(1800, 2000 - 0.12 * Math.hypot(e, n)));
  const view = terrain(gentle);
  const steps = checkRelief(gentle, view);
  assert.ok(steps < 8, `steps ${steps}: the guard gave up`);
  const { outline } = engrave(view);
  assert.equal(outline.filter(row => row < 1).length, 0, 'clipped columns');
  // A far gentler back slope (0.05) still rises past the top edge at any
  // relief the guard may reach: it stops at 300 × 1.15^8 (a known limit).
  const flatter = grid((e, n) => Math.max(1800, 2000 - 0.05 * Math.hypot(e, n)));
  assert.equal(checkRelief(flatter, terrain(flatter)), 8);
});

test('free views keep max(300, 0.85 × visible) whenever the guard does not fire', () => {
  const fixtures = [
    grid(cone),
    grid((e, n) => 3000 - Math.hypot(e, n) * (0.2 + 0.9 * Math.max(0, Math.cos(compass(e, n) - Math.PI / 2)) ** 6)),
    grid((e, n) => Math.max(cone(e, n), 4020 - 4 * Math.hypot(e - 1500, n))),
    grid((e, n) => Math.max(900, 2600 - 0.8 * Math.hypot(e * 1.6, n))),
  ];
  const steps = fixtures.map(g => checkRelief(g, terrain(g)));
  assert.ok(steps.filter(k => k === 0).length >= 3, `steps ${steps}`);
});

test('missing terrain near the summit narrows the view, then gives up', () => {
  const ring = (inner, outer) => grid((e, n) => {
    const r = Math.hypot(e, n);
    return r > inner && r < outer ? NaN : cone(e, n);
  });
  const narrowed = ridgeView({ summit: { source: 'terrain' }, grid: ring(3500, 4000), seed: 0 });
  assert.equal(narrowed.width, 4500);
  assert.ok(Number.isFinite(narrowed.relief));
  assert.equal(ridgeView({ summit: { source: 'terrain' }, grid: ring(1000, 1500), seed: 0 }), null);
  assert.equal(ridgeView({ summit: { source: 'terrain' }, grid: grid(() => NaN), seed: 0 }), null);
});

test('a named peak keeps its name and mapped height, and moves to the top within 300 m', () => {
  // The highest sample sits 240 m east of the grid centre.
  const g = grid((e, n) => Math.max(1000, 3600 - 1.0 * Math.hypot(e - 240, n)));
  const view = ridgeView({ summit: { source: 'peak', lat: 46, lon: 7, name: 'Piz Test', alt: 3598 }, grid: g, seed: 2 });
  assert.equal(view.name, 'Piz Test');
  assert.equal(view.alt, 3598);
  assert.equal(view.elevation, 3600);
  // The same peak 600 m away is out of reach: the summit stays near the centre.
  const far = grid((e, n) => Math.max(1000, 3600 - 1.0 * Math.hypot(e - 600, n)));
  assert.ok(ridgeView({ summit: { source: 'peak', name: 'Far', alt: 3600 }, grid: far, seed: 2 }).elevation < 3400);
});

test('a hand-set view keeps its width, bearing, relief and seed: the Atlas drawing', () => {
  const hand = { lat: 46, lon: 7, width: 5000, bearing: 200, relief: 1234, seed: 9 };
  const g = grid(cone);
  const view = ridgeView({ summit: { source: 'view', view: hand, name: 'Hand', alt: 3999 }, grid: g, seed: 77 });
  assert.deepEqual([view.width, view.bearing, view.relief, view.seed, view.name, view.alt], [5000, 200, 1234, 9, 'Hand', 3999]);
  const atlas = { ...hand, ...project(g, 180 / g.mPerUnit, hand.bearing) };
  assert.equal(view.peak, atlas.peak);
  assert.deepEqual(engrave(view).ink, engrave(atlas).ink);
});

const box = { w: 7.5, s: 45.9, e: 7.8, n: 46.1 };
const peak = (name, alt, extra = {}) => ({ name, alt, lon: 7.6, lat: 46, prominence: null, wikidata: false, ...extra });

test('chooseSummit prefers a hand-set view inside the box', () => {
  const zermatt = { w: 7.6, s: 45.9, e: 7.8, n: 46.1 };
  const matterhorn = peak('Matterhorn', 4478, { lon: 7.6586, lat: 45.9763, prominence: 1042, wikidata: true });
  const choice = chooseSummit({ box: zermatt, peaks: [peak('Dom', 4545, { prominence: 2000 }), matterhorn] });
  assert.equal(choice.source, 'view');
  assert.equal(choice.view, VIEWS['mattertal-saastal']);
  assert.deepEqual([choice.name, choice.alt], ['Matterhorn', 4478]);
  // Views outside the box are ignored.
  const elsewhere = chooseSummit({ box: { w: 140.6, s: 42.8, e: 140.8, n: 42.9 }, peaks: [] });
  assert.deepEqual(elsewhere, { source: 'terrain' });
});

test('chooseSummit ranks peaks by prominence, then wikidata, then height, then name', () => {
  const pick = peaks => chooseSummit({ box, peaks, views: {} });
  const low = peak('Low', 2800, { prominence: 900, lon: 7.55, lat: 45.95 });
  const high = peak('High', 3500, { wikidata: true });
  assert.deepEqual(pick([high, low]), { source: 'peak', lat: 45.95, lon: 7.55, name: 'Low', alt: 2800 });
  assert.equal(pick([low, peak('Big', 2000, { prominence: 1200 })]).name, 'Big');
  assert.equal(pick([peak('Tall', 3600), peak('Known', 2500, { wikidata: true })]).name, 'Known');
  assert.equal(pick([peak('Small', 2500), peak('Tall', 3600)]).name, 'Tall');
  assert.equal(pick([peak('Bravo', 3000), peak('Alpha', 3000)]).name, 'Alpha');
  // Peaks cached before prominence and wikidata were parsed have neither field.
  assert.equal(pick([{ name: 'Old', alt: 3100, lon: 7.6, lat: 46 }, peak('Older', 3000)]).name, 'Old');
  // A peak outside the box never wins; no peak inside means terrain.
  assert.deepEqual(pick([peak('Outside', 4000, { lon: 8.5, prominence: 3000 })]), { source: 'terrain' });
  assert.deepEqual(chooseSummit({ box, peaks: undefined, views: {} }), { source: 'terrain' });
});

test('seedFor is a stable 32-bit hash', () => {
  assert.equal(seedFor('a'), 3826002220);
  assert.equal(seedFor('zermatt'), seedFor('zermatt'));
  assert.notEqual(seedFor('zermatt'), seedFor('verbier'));
  for (const key of ['', 'a', 'niseko', 'Les Trois Vallées']) {
    const s = seedFor(key);
    assert.ok(Number.isInteger(s) && s >= 0 && s < 2 ** 32);
  }
});

const tiles = terrariumTiles;

test('summitGrid also says where its samples are', () => {
  const g = summitGrid({ lat: 46, lon: 7.6 }, 1000, () => null);
  assert.equal(g.z, 12);
  assert.ok(Number.isInteger(g.x0) && Number.isInteger(g.y0));
  const n = 256 * 2 ** 12, c = (g.w - 1) / 2;
  assert.equal(g.x0 + c, Math.floor((7.6 + 180) / 360 * n));
});

test('boxSummit finds the highest terrain inside the box, at a grid of at most 512 samples', () => {
  // Two hills inside the box, and higher ground in a strip just north of it
  // (inside the square grid, outside the box).
  const hill = (lon, lat, x, y, top) => top - 3000 * Math.hypot(lon - x, (lat - y) * 1.4);
  const f = (lon, lat) => lat > box.n && lat < box.n + 0.003 ? 5000
    : Math.max(1000, hill(lon, lat, 7.62, 46.03, 3100), hill(lon, lat, 7.52, 45.92, 3300));
  assert.equal(boxZoom(box), 11);
  assert.equal(boxZoom({ w: 7.6, s: 45.98, e: 7.7, n: 46.02 }), 12);
  assert.equal(boxZoom({ w: 5, s: 45, e: 9, n: 47 }), 7);
  const top = boxSummit(box, tiles(f));
  const tol = 360 / (256 * 2 ** 11);
  assert.ok(Math.abs(top.lon - 7.52) < 2 * tol && Math.abs(top.lat - 45.92) < 2 * tol, JSON.stringify(top));
  assert.equal(boxSummit(box, () => null), null);
});
