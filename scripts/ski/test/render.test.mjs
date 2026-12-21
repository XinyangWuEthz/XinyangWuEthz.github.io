import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderMap } from '../../../src/lib/atlas/render.mjs';
import { elevationGrid } from '../../../src/lib/atlas/terrain.mjs';
import { makeProjection } from '../../../src/lib/atlas/project.mjs';
import { toPathD } from '../../../src/lib/atlas/paths.mjs';
import { PHONE_LINE } from '../../../src/lib/atlas/style.mjs';

// 6 x 6 km around 46.0 N, 7.75 E (same frame as terrain.test.mjs)
const dLon = 3000 / (111320 * Math.cos(46 * Math.PI / 180)), dLat = 3000 / 110574;
const frame = { w: 7.75 - dLon, e: 7.75 + dLon, s: 46 - dLat, n: 46 + dLat };

// Terrarium tile whose elevation rises 4 m per pixel west to east (1000-2020 m), so contours exist.
const tile = new Uint8Array(256 * 256 * 4);
for (let i = 0; i < 256 * 256; i++) {
  const v = 1000 + 4 * (i % 256) + 32768;
  tile.set([Math.floor(v / 256), v % 256, 0, 255], i * 4);
}
const getTile = () => tile;
const terrain = { step: 50, phoneStep: 200, fade: { inset: 40, blur: 22 } };
const run = [{ lon: frame.w + dLon * 0.2, lat: frame.n - dLat * 0.3 }, { lon: frame.w + dLon, lat: frame.n - dLat }, { lon: frame.e - dLon * 0.2, lat: frame.s + dLat * 0.4 }];

test('renderMap draws terrain and a line set on the elevation grid', async () => {
  const map = await renderMap({
    frame, getTile, encodePng: async () => 'data:image/png;base64,c2hhZGU=', terrain,
    lineSets: [{ name: 'runs', lines: [run], minStep: 1, stroke: '#1237B0', width: 2, opacity: 0.4, ink: true }],
  });
  const grid = elevationGrid(frame, getTile);
  assert.deepEqual([map.w, map.h], [grid.w, grid.h]);
  assert.deepEqual([map.grid.w, map.grid.h], [grid.w, grid.h]);
  assert.match(map.terrainSvg, /<path d="M/);
  assert.ok(map.terrainSvg.includes('href="data:image/png;base64,c2hhZGU="'), 'async encoder output is awaited');
  assert.ok(map.terrainPhoneSvg.includes(`stroke-width="${PHONE_LINE.width}"`));
  assert.ok(map.terrainSvg.length > map.terrainPhoneSvg.length, 'phone terrain has fewer contours');
  const proj = makeProjection({ lat: frame.n, lon: frame.w });
  const d = toPathD(run.map(p => proj.toXY(p.lon, p.lat)), 1);
  assert.ok(d.length > 0);
  assert.ok(map.linesSvg.includes(`<g class="runs"><path d="${d}"/></g>`), map.linesSvg);
  assert.deepEqual(map.proj.toXY(frame.w, frame.n), [0, 0]);
});

test('renderMap works with no line sets and a plain string encoder', async () => {
  const map = await renderMap({ frame, getTile, encodePng: () => 'data:image/png;base64,eA==', terrain });
  assert.match(map.terrainSvg, /<path d="M/);
  assert.ok(!map.linesSvg.includes('<path'));
  assert.equal(map.linesPhoneSvg, null);
});

test('phone styles reuse projected paths and can be skipped along with phone terrain', async () => {
  const args = {
    frame, getTile, encodePng: () => 'data:image/png;base64,eA==', terrain,
    lineSets: [{
      name: 'runs', lines: [run], minStep: 1, stroke: '#1237B0', width: 2, opacity: 0.4,
      phoneStyle: { width: 'clamp(1px, .85vw, 1.85px)', opacity: 0.45 },
    }],
  };
  const both = await renderMap(args), desktopOnly = await renderMap({ ...args, phone: false });
  assert.match(both.linesSvg, /stroke-width:2px;stroke-opacity:0\.4/);
  assert.equal(both.linesPhoneSvg, both.linesSvg.replace('2px;stroke-opacity:0.4', 'clamp(1px, .85vw, 1.85px);stroke-opacity:0.45'));
  assert.equal(desktopOnly.linesPhoneSvg, null);
  assert.equal(desktopOnly.linesSvg, both.linesSvg);
  assert.equal(desktopOnly.terrainPhoneSvg, null);
  assert.equal(desktopOnly.terrainSvg, both.terrainSvg);
});
