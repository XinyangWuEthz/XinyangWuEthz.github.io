import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as poster from '../../../src/lib/atlas/poster.mjs';
const { groupPicks, posterStats, panelScale } = poster;
import { tilesFor } from '../../../src/lib/atlas/terrain.mjs';

const INDEX = JSON.parse(fs.readFileSync(new URL('../../../public/ski/make/resorts.json', import.meta.url), 'utf8'));
const list = Array.isArray(INDEX) ? INDEX : INDEX.resorts;
const real = name => list.find(e => e.name === name);
const zermatt = real('Zermatt - Breuil-Cervinia');
const saas = real('Saas Fee');
const valtournenche = real('Valtournenche');
const verbier = list.find(e => e.id === 'fa9477e20c');
const trois = real('Les Trois Vallées');
const courchevel = real('Courchevel');

test('picks whose boxes overlap form one panel; others follow in pick order', () => {
  const g = groupPicks([zermatt, verbier, saas]);
  assert.equal(g.length, 2);
  assert.deepEqual(g[0].entries.map(e => e.id), [zermatt.id, saas.id]);
  assert.deepEqual(g[1].entries.map(e => e.id), [verbier.id]);
  assert.deepEqual(g[0].box, {
    w: Math.min(zermatt.box[0], saas.box[0]), s: Math.min(zermatt.box[1], saas.box[1]),
    e: Math.max(zermatt.box[2], saas.box[2]), n: Math.max(zermatt.box[3], saas.box[3]),
  });
});

test('group order follows the first pick of each group', () => {
  const g = groupPicks([verbier, zermatt, saas]);
  assert.deepEqual(g.map(x => x.entries[0].id), [verbier.id, zermatt.id]);
});

test('statistics skip a resort lying inside a larger picked one', () => {
  const s = posterStats([trois, courchevel]);
  assert.equal(s.resorts, 1);
  assert.equal(s.pisteKm, Math.round(Object.values(trois.km).reduce((a, b) => a + b, 0)));
  assert.equal(s.top, trois.top);
});

test('statistics count partly overlapping areas, and identical boxes both', () => {
  const s = posterStats([zermatt, valtournenche]);
  assert.equal(s.resorts, 2);
  const km = e => Object.values(e.km).reduce((a, b) => a + b, 0);
  assert.equal(s.pisteKm, Math.round(km(zermatt) + km(valtournenche)));
  assert.equal(s.top, Math.max(zermatt.top, valtournenche.top));
  const twin = { ...zermatt, id: 'twin' };
  assert.equal(posterStats([zermatt, twin]).resorts, 2);
});

test('the overview helpers are gone: the ridge band replaced the overview map', () => {
  for (const name of ['overviewMode', 'overviewScale', 'outlineSvg']) assert.equal(poster[name], undefined, name);
});

test('panelScale', () => {
  const square = (lat, km) => ({ w: 7, e: 7 + km * 1000 / (111320 * Math.cos(lat * Math.PI / 180)), s: lat - km * 1000 / 110574, n: lat });
  assert.deepEqual(panelScale({ w: 7, e: 7.1, s: 46, n: 46.1 }), { mPerUnit: 28, zoom: 12, step: 50 });
  const big = square(46, 40);
  const p = panelScale(big);
  assert.ok(Math.abs(p.mPerUnit - 57) < 1, String(p.mPerUnit));
  assert.equal(p.zoom, 11);
  assert.equal(p.step, 100);
  const tiles = tilesFor(big, p.zoom).length;
  assert.ok(tiles <= 64);
});
