import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ridgeTiles, ridgeWidth, summitFromTiles, ridgeFromTiles, inkRgba, paperRgba } from '../../../src/lib/atlas/browser/ridgeJob.mjs';
import { handle } from '../../../src/lib/atlas/browser/worker.mjs';
import { VIEWS, W, H, chooseSummit, boxZoom, boxSummit, project, engrave, columnX, summitColumn } from '../../../src/lib/atlas/ridge.mjs';
import { summitGrid, tilesFor } from '../../../src/lib/atlas/terrain.mjs';
import { parsePistes } from '../../../src/lib/atlas/pistes.mjs';
import { PALETTE } from '../../../src/lib/atlas/style.mjs';
import { terrariumTiles } from './terrarium.mjs';

const SUMMIT = { lat: 46, lon: 7.6 };
const mercX = (lon, n) => (lon + 180) / 360 * n;
const mercY = (lat, n) => { const r = lat * Math.PI / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n; };
const metresFrom = (p, lon, lat) => Math.hypot((lon - p.lon) * 111320 * Math.cos(p.lat * Math.PI / 180), (lat - p.lat) * 110574);
// A cone around p: 4000 m at the top, 1.2 m down per metre, a 1000 m floor.
const coneAt = p => (lon, lat) => Math.max(1000, 4000 - 1.2 * metresFrom(p, lon, lat));
// The Map the worker builds: 'z/x/y' → RGBA bytes.
const tileMap = (list, f) => {
  const get = terrariumTiles(f);
  return new Map(list.map(({ z, x, y }) => [`${z}/${x}/${y}`, get(x, y, z)]));
};
const asPairs = map => [...map].map(([k, d]) => [k, d.slice().buffer]);

test('ridgeTiles: a 46°N summit at 6000 m needs 9–16 z12 tiles covering summit ± 7 km', () => {
  const list = ridgeTiles(SUMMIT, 6000);
  assert.ok(list.length >= 9 && list.length <= 16, `${list.length} tiles`);
  assert.ok(list.every(t => t.z === 12));
  const n = 2 ** 12, dLat = 7000 / 110574, dLon = 7000 / (111320 * Math.cos(46 * Math.PI / 180));
  const xs = list.map(t => t.x), ys = list.map(t => t.y);
  assert.equal(Math.min(...xs), Math.floor(mercX(SUMMIT.lon - dLon, n)));
  assert.equal(Math.max(...xs), Math.floor(mercX(SUMMIT.lon + dLon, n)));
  assert.equal(Math.min(...ys), Math.floor(mercY(SUMMIT.lat + dLat, n)));
  assert.equal(Math.max(...ys), Math.floor(mercY(SUMMIT.lat - dLat, n)));
  // Every tile the summit grid at this width reads is in the list.
  const keys = new Set(list.map(t => `${t.x}/${t.y}`)), read = new Set();
  summitGrid(SUMMIT, 6000, (tx, ty) => { read.add(`${tx}/${ty}`); return null; });
  for (const k of read) assert.ok(keys.has(k), `grid reads ${k}`);
  assert.deepEqual(ridgeTiles(SUMMIT), list, 'width defaults to 6000');
});

test('ridgeWidth is the width the view draws at: a hand-set view its own, else 6000', () => {
  const matterhorn = VIEWS['mattertal-saastal'];
  assert.equal(ridgeWidth({ source: 'view', view: matterhorn, name: null, alt: null }), 5300);
  assert.equal(ridgeWidth({ source: 'peak', lat: 46, lon: 7, name: 'X', alt: 3000 }), 6000);
  assert.equal(ridgeWidth({ source: 'terrain' }), 6000);
  assert.ok(ridgeTiles(matterhorn, 5300).length <= ridgeTiles(matterhorn, 6000).length);
});

test('ridgeFromTiles draws a free view with finite relief on synthetic tiles, null on void', () => {
  const tiles = tileMap(ridgeTiles(SUMMIT, 6000), coneAt(SUMMIT));
  const choice = { source: 'peak', ...SUMMIT, name: 'Piz Cone', alt: 3998 };
  const r = ridgeFromTiles({ choice, summit: SUMMIT, seed: 3, tiles, scale: 1 });
  assert.deepEqual([r.w, r.h, r.ink.length], [W, H, W * H]);
  assert.ok(r.ink instanceof Uint8Array);
  assert.deepEqual([r.name, r.alt], ['Piz Cone', 3998]);
  assert.ok(Number.isFinite(r.view.relief) && r.view.relief >= 300, `relief ${r.view.relief}`);
  const inked = r.ink.reduce((s, a) => s + (a > 0), 0);
  assert.ok(inked > 0.15 * W * H && inked < 0.95 * W * H, `inked ${inked}`);
  // The terrain rule draws the same summit unnamed, labelled with its terrain height.
  const free = ridgeFromTiles({ choice: { source: 'terrain' }, summit: SUMMIT, seed: 3, tiles, scale: 1 });
  assert.equal(free.name, null);
  assert.ok(Math.abs(free.alt - 4000) <= 30, `alt ${free.alt}`);
  assert.equal(ridgeFromTiles({ choice, summit: SUMMIT, seed: 3, tiles: new Map(), scale: 1 }), null);
});

test('ridgeFromTiles draws a hand-set view exactly as the Atlas does', () => {
  const hand = VIEWS['mattertal-saastal'];
  const choice = chooseSummit({ box: { w: 7.6, s: 45.9, e: 7.8, n: 46.1 }, peaks: [] });
  assert.equal(choice.source, 'view');
  const f = coneAt(hand), tiles = tileMap(ridgeTiles(hand, ridgeWidth(choice)), f);
  const r = ridgeFromTiles({ choice, summit: { lat: hand.lat, lon: hand.lon }, seed: 99, tiles, scale: 1 });
  // scripts/ski/ridges.mjs: summitGrid(view, view.width), project at 180 m, the view's own seed.
  const get = terrariumTiles(f), grid = summitGrid(hand, hand.width, (tx, ty) => get(tx, ty, 12));
  const atlas = { ...hand, ...project(grid, 180 / grid.mPerUnit, hand.bearing) };
  assert.deepEqual(r.ink, engrave(atlas).ink);
  assert.equal(r.view.relief, hand.relief);
});

test('ridgeFromTiles treats the seabed as sea level: negative samples draw as 0, a void stays a void', () => {
  // A steep coastal cone: its foot is under the sea in one world and at sea level in the other.
  const steep = p => (lon, lat) => 4000 - 1.5 * metresFrom(p, lon, lat);
  const sea = (lon, lat) => Math.max(-900, steep(SUMMIT)(lon, lat)), shore = (lon, lat) => Math.max(0, steep(SUMMIT)(lon, lat));
  const list = ridgeTiles(SUMMIT, 6000);
  for (const choice of [{ source: 'terrain' }, { source: 'peak', ...SUMMIT, name: 'Piz Coast', alt: 4000 }]) {
    const wet = ridgeFromTiles({ choice, summit: SUMMIT, seed: 5, tiles: tileMap(list, sea), scale: 1 });
    const dry = ridgeFromTiles({ choice, summit: SUMMIT, seed: 5, tiles: tileMap(list, shore), scale: 1 });
    assert.deepEqual([wet.view.bearing, wet.view.relief, wet.view.peak], [dry.view.bearing, dry.view.relief, dry.view.peak], choice.source);
    assert.deepEqual(wet.ink, dry.ink, `${choice.source}: ink`);
    assert.deepEqual(wet.silhouette, dry.silhouette, `${choice.source}: silhouette`);
  }
  // Missing tiles are still missing terrain, not sea level.
  assert.equal(ridgeFromTiles({ choice: { source: 'terrain' }, summit: SUMMIT, seed: 5, tiles: new Map(), scale: 1 }), null);
});

test('peakX is the summit column (camera x = 0) as a share of the drawn width', () => {
  for (const scale of [1, 2]) {
    assert.equal(columnX(summitColumn(scale), 6000, scale), 0);
    assert.ok(columnX(summitColumn(scale) - 1, 6000, scale) < 0 && columnX(summitColumn(scale) + 1, 6000, scale) > 0);
  }
  const tiles = tileMap(ridgeTiles(SUMMIT, 6000), coneAt(SUMMIT));
  const choice = { source: 'terrain' };
  const one = ridgeFromTiles({ choice, summit: SUMMIT, seed: 1, tiles, scale: 1 });
  const two = ridgeFromTiles({ choice, summit: SUMMIT, seed: 1, tiles, scale: 2 });
  assert.equal(one.peakX, (summitColumn(1) + 0.5) / W);
  assert.equal(two.peakX, (summitColumn(2) + 0.5) / (2 * W));
  assert.deepEqual([two.w, two.h, two.ink.length], [2 * W, 2 * H, 4 * W * H]);
  // On a cone the highest drawn column sits at peakX (rock texture moves it a little).
  const { outline } = engrave({ ...one.view }, { scale: 1 });
  const top = Math.min(...outline), cols = [...outline.keys()].filter(i => outline[i] <= top + 2);
  const mid = cols.reduce((s, i) => s + i + 0.5, 0) / cols.length / W;
  assert.ok(Math.abs(mid - one.peakX) < 0.03, `top columns centre ${mid}, peakX ${one.peakX}`);
});

test('summitFromTiles finds the box summit from the box tiles at boxZoom', () => {
  const box = { w: 7.5, s: 45.9, e: 7.8, n: 46.1 }, z = boxZoom(box);
  const hill = (lon, lat) => Math.max(1000, 3300 - 3000 * Math.hypot(lon - 7.52, (lat - 45.92) * 1.4));
  const get = terrariumTiles(hill);
  const tiles = tileMap(tilesFor(box, z), hill);
  assert.deepEqual(summitFromTiles(box, z, tiles), boxSummit(box, get));
  assert.equal(summitFromTiles(box, z, new Map()), null);
  assert.throws(() => summitFromTiles(box, z + 1, tiles), /z11/);
});

test('inkRgba paints PALETTE.ink with the ink as alpha', () => {
  const rgba = inkRgba(Uint8Array.from([0, 128, 255]));
  assert.ok(rgba instanceof Uint8ClampedArray);
  const [r, g, b] = [1, 3, 5].map(i => parseInt(PALETTE.ink.slice(i, i + 2), 16));
  assert.deepEqual([...rgba], [r, g, b, 0, r, g, b, 128, r, g, b, 255]);
});

test('paperRgba paints PALETTE.paper with the silhouette as alpha', () => {
  const rgba = paperRgba(Uint8Array.from([0, 77, 255]));
  assert.ok(rgba instanceof Uint8ClampedArray);
  assert.equal(PALETTE.paper, '#FBFAF7');
  assert.deepEqual([...rgba], [0xFB, 0xFA, 0xF7, 0, 0xFB, 0xFA, 0xF7, 77, 0xFB, 0xFA, 0xF7, 255]);
});

test('worker: a ridge job answers a PNG of the print and one of its paper, with its label and peakX', async () => {
  const tiles = tileMap(ridgeTiles(SUMMIT, 6000), coneAt(SUMMIT));
  const choice = { source: 'peak', ...SUMMIT, name: 'Piz Cone', alt: 3998 };
  const seen = [];
  const encodePng = async img => { seen.push(img); return seen.length === 1 ? 'data:image/png;base64,UklER0U=' : 'data:image/png;base64,UEFQRVI='; };
  const msg = { id: 7, kind: 'ridge', choice, summit: SUMMIT, seed: 3, tiles: asPairs(tiles), scale: 2 };
  const answer = await handle(msg, { encodePng });
  const direct = ridgeFromTiles({ choice, summit: SUMMIT, seed: 3, tiles, scale: 2 });
  assert.deepEqual(answer, {
    id: 7, png: 'data:image/png;base64,UklER0U=', paper: 'data:image/png;base64,UEFQRVI=', w: 2 * W, h: 2 * H,
    name: 'Piz Cone', alt: 3998, elevation: Math.round(direct.view.elevation), peakX: direct.peakX,
  });
  assert.equal(seen.length, 2);
  for (const img of seen) assert.deepEqual([img.width, img.height], [2 * W, 2 * H]);
  assert.deepEqual(seen[0].rgba, inkRgba(direct.ink));
  // The paper: PALETTE.paper, alpha the print's paper (its silhouette, clear below the terrain front).
  assert.deepEqual(seen[1].rgba, paperRgba(direct.paper));
  assert.deepEqual(direct.silhouette, engrave(direct.view, { scale: 2 }).silhouette);
  const alpha = seen[1].rgba.filter((_, i) => i % 4 === 3);
  assert.deepEqual(Uint8Array.from(alpha), direct.paper);
});

test('the paper is the silhouette, except clear where the terrain stops short of the bottom edge', () => {
  // A hand-set view keeps its own relief: over a high plateau (3300 m floor) the nearest terrain it scans
  // lands above the bottom edge, as Verbier's real terrain does, leaving paper with no ink below it.
  const view = VIEWS.verbier, at = { lat: view.lat, lon: view.lon };
  const tiles = tileMap(ridgeTiles(at, view.width), (lon, lat) => Math.max(3300, coneAt(at)(lon, lat)));
  const choice = { source: 'view', view, name: null, alt: null };
  const r = ridgeFromTiles({ choice, summit: at, seed: 3, tiles, scale: 2 });
  const { voids, silhouette, ink, outline, width: w } = engrave(r.view, { scale: 2 });
  let cleared = 0;
  for (let k = 0; k < silhouette.length; k++) {
    if (voids[k]) {
      // a void: below the ridge line, no face drawn, so no ink
      assert.equal(ink[k], 0, `ink at void ${k}`);
      assert.ok(Math.floor(k / w) >= outline[k % w], `void ${k} above the outline`);
      assert.equal(r.paper[k], 0, `paper at void ${k}`);
      if (silhouette[k] > 0) cleared++;
    } else assert.equal(r.paper[k], silhouette[k], `paper differs from the silhouette at ${k}`);
  }
  // That strip had paper and no ink: a pale wedge over the print behind.
  assert.ok(cleared > 1000, `${cleared} void pixels cleared`);
  // The Atlas keeps its silhouette as it was: paper there too.
  assert.ok(silhouette.some((v, k) => voids[k] && v > 0));
});

test('worker: missing terrain answers "no terrain"; a thrown error answers its message', async () => {
  const encodePng = async () => assert.fail('nothing to encode');
  const base = { kind: 'ridge', choice: { source: 'terrain' }, summit: SUMMIT, seed: 0, scale: 2 };
  assert.deepEqual(await handle({ id: 1, ...base, tiles: [] }, { encodePng }), { id: 1, error: 'no terrain' });
  const bad = await handle({ id: 2, ...base, tiles: asPairs(tileMap(ridgeTiles(SUMMIT), coneAt(SUMMIT))), scale: 1.5 }, { encodePng });
  assert.deepEqual(bad, { id: 2, error: 'ridge scale must be a positive integer, got 1.5' });
  assert.deepEqual(await handle({ id: 3, kind: 'nope' }), { id: 3, error: 'unknown worker job kind: nope' });
});

test('worker: a summit job answers the box summit or null', async () => {
  const box = { w: 7.5, s: 45.9, e: 7.8, n: 46.1 }, z = boxZoom(box);
  const hill = (lon, lat) => Math.max(1000, 3300 - 3000 * Math.hypot(lon - 7.52, (lat - 45.92) * 1.4));
  const tiles = tileMap(tilesFor(box, z), hill);
  assert.deepEqual(await handle({ id: 4, kind: 'summit', box, z, tiles: asPairs(tiles) }), { id: 4, summit: summitFromTiles(box, z, tiles) });
  assert.deepEqual(await handle({ id: 5, kind: 'summit', box, z, tiles: [] }), { id: 5, summit: null });
});

test('worker: a message without kind is still a terrain job, unchanged', async () => {
  const tile = new Uint8ClampedArray([1, 2, 3, 4]);
  const calls = [];
  const render = async args => { calls.push(args); return { w: 12, h: 34, terrainSvg: '<svg/>', grid: {}, extra: 1 }; };
  const encodePng = async () => 'png';
  const msg = { id: 9, frame: { w: 1, s: 2, e: 3, n: 4 }, mPerUnit: 28, refLat: 46, zoom: 12, terrain: { step: 50 }, tiles: [['12/5/6', tile.buffer]] };
  assert.deepEqual(await handle(msg, { encodePng, render }), { id: 9, w: 12, h: 34, terrainSvg: '<svg/>' });
  const a = calls[0];
  assert.deepEqual([a.frame, a.mPerUnit, a.refLat, a.zoom, a.terrain, a.phone, a.encodePng], [msg.frame, 28, 46, 12, msg.terrain, false, encodePng]);
  assert.deepEqual(a.getTile(5, 6), tile);
  assert.equal(a.getTile(5, 7), null);
  const failing = async () => { throw new Error('missing terrain tile 12/5/7'); };
  assert.deepEqual(await handle(msg, { render: failing }), { id: 9, error: 'missing terrain tile 12/5/7' });
});

test('worker: self.onmessage posts the answer of each job', async () => {
  const posted = [];
  const had = 'self' in globalThis, old = globalThis.self;
  globalThis.self = { postMessage: m => posted.push(m) };
  try {
    await import(`../../../src/lib/atlas/browser/worker.mjs?self=${Date.now()}`);
    assert.equal(typeof globalThis.self.onmessage, 'function');
    await globalThis.self.onmessage({ data: { id: 11, kind: 'summit', box: { w: 7.5, s: 45.9, e: 7.8, n: 46.1 }, z: 11, tiles: [] } });
    assert.deepEqual(posted, [{ id: 11, summit: null }]);
  } finally {
    if (had) globalThis.self = old; else delete globalThis.self;
  }
});

test('parsePistes falls back to name:en for a peak with no Latin name', () => {
  const node = (tags, lon = 140.68) => ({ type: 'node', lon, lat: 42.86, tags: { natural: 'peak', ...tags } });
  const { peaks } = parsePistes({ elements: [
    node({ name: 'ニセコアンヌプリ', 'name:en': 'Niseko Annupuri', ele: '1308' }),
    node({ name: 'イワオヌプリ', ele: '1116' }, 140.6),
    node({ name: 'Mt Latin', 'name:en': 'Ignored', ele: '900' }, 140.5),
  ] });
  assert.deepEqual(peaks.map(p => [p.name, p.alt]), [['Niseko Annupuri', 1308], ['Mt Latin', 900]]);
});
