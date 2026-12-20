// The poster tool's pure half (src/lib/atlas/browser/app.mjs): picks, panel plan, composed SVGs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  MAX_PICKS, LIMIT_NOTE, addPick, defaultTitle, toRoman, planPoster, panelLines, posterSvg, previewSvg, sizeFor,
} from '../../../src/lib/atlas/browser/app.mjs';
import { renderMap } from '../../../src/lib/atlas/render.mjs';
import { parsePistes, pisteLineSets } from '../../../src/lib/atlas/pistes.mjs';
import { terrainSvg } from '../../../src/lib/atlas/terrain.mjs';

const index = JSON.parse(fs.readFileSync('public/ski/make/resorts.json', 'utf8')).resorts;
const byId = id => index.find(r => r.id === id);
const ZERMATT = byId('fc76f378a2'), VERBIER = byId('fa9477e20c'), TROIS = byId('68b126bc31');
const COURCHEVEL = byId('23365b5cea'), NISEKO = byId('7467b4b92b');
const ALPS = [ZERMATT, VERBIER, TROIS, COURCHEVEL];
const fixture = parsePistes(JSON.parse(fs.readFileSync('scripts/ski/test/fixtures/overpass-small.json', 'utf8')));
const fonts = { plex: 'UExFWA==', plexExt: 'RVhU', fondamento: 'Rk9ORA==' };
const flat = (w, h) => terrainSvg({ w, h, contours: 'M1 1L9 9', shadeHref: 'data:image/png;base64,AAAA' });

test('picks: duplicates are ignored and a tenth pick is refused with a note', () => {
  let picks = [];
  for (const r of index.slice(0, MAX_PICKS)) picks = addPick(picks, r).picks;
  assert.equal(picks.length, 9);
  assert.equal(addPick(picks, picks[0]).picks, picks);
  const tenth = addPick(picks, index[MAX_PICKS]);
  assert.equal(tenth.picks.length, 9);
  assert.equal(tenth.note, LIMIT_NOTE);
  assert.equal(LIMIT_NOTE, 'Up to nine resorts');
  assert.equal(addPick([], ZERMATT).note, undefined);
});

test('the default title joins the picked names', () => {
  assert.equal(defaultTitle([ZERMATT, TROIS]), 'Zermatt - Breuil-Cervinia · Les Trois Vallées');
  assert.equal(defaultTitle([]), '');
});

test('roman numerals up to nine', () =>
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 9].map(toRoman), ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX']));

test('plan: overlapping picks share a numbered panel, terrain overview for the Alps', () => {
  const plan = planPoster(ALPS);
  assert.deepEqual(plan.panels.map(p => p.numeral), ['I', 'II', 'III']);
  assert.deepEqual(plan.panels.map(p => p.entries.length), [1, 1, 2]);
  assert.equal(plan.panels[2].name, 'Les Trois Vallées · Courchevel');
  assert.equal(plan.panels[2].country, 'France');
  for (const p of plan.panels) {
    assert.ok(p.w > 100 && p.h > 100 && p.zoom <= 12, p.key);
    assert.deepEqual(p.frame, { w: p.box.w, e: p.box.e, s: p.box.s, n: p.box.n });
  }
  assert.equal(new Set(plan.panels.map(p => p.key)).size, 3);
  assert.equal(plan.overview.mode, 'terrain');
  assert.ok(Math.abs(Math.max(plan.overview.w, plan.overview.h) - 1000) <= 2);
  assert.equal(plan.stats.resorts, 3, 'Courchevel lies inside Les Trois Vallées and is not counted twice');
});

test('plan: a pick far away turns the overview into a land outline; one pick has none', () => {
  assert.equal(planPoster([...ALPS, NISEKO]).overview.mode, 'outline');
  const one = planPoster([ZERMATT]);
  assert.equal(one.overview, null);
  assert.equal(one.panels.length, 1);
  assert.equal(planPoster([]).panels.length, 0);
});

test('panel sizes and piste lines match what renderMap (the worker) draws for the same frame', async () => {
  const [p] = planPoster([ZERMATT]).panels;
  const tile = new Uint8ClampedArray(256 * 256 * 4).fill(128);
  const r = await renderMap({
    frame: p.frame, mPerUnit: p.mPerUnit, refLat: p.refLat, zoom: p.zoom, getTile: () => tile, encodePng: () => 'data:,',
    terrain: { step: p.step, phoneStep: 200 }, lineSets: pisteLineSets(fixture), phone: false,
  });
  assert.deepEqual(sizeFor(p.frame, p.mPerUnit, p.refLat), { w: r.w, h: r.h });
  assert.deepEqual([p.w, p.h], [r.w, r.h]);
  assert.equal(panelLines(p, [fixture]), r.linesSvg);
});

test('the poster composes while data is missing: no terrain and no pistes yet', () => {
  const plan = planPoster(ALPS);
  const svg = posterSvg({ plan, terrain: new Map(), pistes: new Map(), title: defaultTitle(ALPS), fonts });
  assert.match(svg, /^<svg/);
  assert.doesNotMatch(svg, /undefined|NaN/);
  for (const n of ['Zermatt - Breuil-Cervinia', 'Les Trois Vallées · Courchevel']) assert.ok(svg.includes(n), n);
  assert.ok(svg.includes('3 resorts'));
});

test('a panel with terrain and pistes draws both; a failed neighbour does not stop it', () => {
  const plan = planPoster([ZERMATT, TROIS]);
  const [z, t] = plan.panels;
  const terrain = new Map([[z.key, flat(z.w, z.h)], [plan.overview.key, flat(plan.overview.w, plan.overview.h)]]);
  const inFrame = { name: 'Testhorn', alt: 3500, lon: 7.72, lat: 45.96 };
  const pistes = new Map([[ZERMATT.id, { ...fixture, peaks: [...fixture.peaks, inFrame] }]]);   // Les Trois Vallées failed: no entry
  const svg = posterSvg({ plan, terrain, pistes, title: 'Two', fonts });
  assert.equal((svg.match(/M1 1L9 9/g) || []).length, 2, 'Zermatt terrain and the overview terrain');
  assert.match(svg, /stroke="#1237B0"/);
  assert.ok(svg.includes(t.name));
  // a peak inside the frame is labelled with its altitude; the fixture's Gornergrat lies north of the frame
  assert.match(svg, /Testhorn<tspan[^>]*>3500</);
  assert.ok(!svg.includes('Gornergrat'));
});

test('maps only: all panels or one', () => {
  const plan = planPoster(ALPS);
  const all = posterSvg({ plan, terrain: new Map(), pistes: new Map(), title: 'x', fonts, kind: 'maps' });
  assert.doesNotMatch(all, /km of pistes/);
  for (const p of plan.panels) assert.ok(all.includes(p.name), p.name);
  const one = posterSvg({ plan, terrain: new Map(), pistes: new Map(), title: 'x', fonts, kind: 'maps', only: 1 });
  assert.ok(one.includes(plan.panels[1].name));
  assert.ok(!one.includes(plan.panels[0].name));
});

test('the preview leaves the embedded fonts out (the page has them already)', () => {
  const plan = planPoster([ZERMATT]);
  const svg = previewSvg({ plan, terrain: new Map(), pistes: new Map(), title: 'Zermatt' });
  assert.doesNotMatch(svg, /@font-face|<style/);
  assert.ok(svg.includes('Zermatt'));
});
