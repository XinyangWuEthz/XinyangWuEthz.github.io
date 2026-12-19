// Checks on the built site (run `npm run build` first).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const html = fs.readFileSync('dist/ski/index.html', 'utf8');
const home = fs.readFileSync('dist/index.html', 'utf8');

test('page renders nine regions and the index', () => {
  assert.match(html, /<h1[^>]*>\s*Ski Atlas\s*<\/h1>/);
  assert.equal((html.match(/data-region="/g) || []).length, 9);
  assert.equal((html.match(/<tbody[\s\S]*?<\/tbody>/)[0].match(/<tr/g) || []).length, 9);
});

test('page weight', () => assert.ok(Buffer.byteLength(html) <= 600_000, `${Buffer.byteLength(html)} bytes`));

test('footer links to it from the homepage', () => assert.match(home, /href="\/ski\/"/));

test('not in the header nav', () => assert.doesNotMatch(home.match(/<header[\s\S]*?<\/header>/)[0], /\/ski\//));

test('credits OpenStreetMap and the terrain sources', () => {
  assert.match(html, /OpenStreetMap contributors/);
  assert.match(html, /ODbL/);
  assert.match(html, /Copernicus/);
});

test('no Chinese text on the page', () => assert.doesNotMatch(html, /[\u3000-\u303f\u4e00-\u9fff\uff00-\uffef]/));

test('an overview map comes before the regions and links to each of them', () => {
  const ov = html.indexOf('class="overview'), first = html.indexOf('data-region="');
  assert.ok(ov > 0 && ov < first, 'overview before the first region');
  const block = html.slice(ov, first);
  for (const id of [...html.matchAll(/data-region="([^"]+)"/g)].map(m => m[1])) assert.match(block, new RegExp(`href="#r-${id}"`));
});

test('every resort dot on the overview carries its name as a hover label', () => {
  const ov = html.slice(html.indexOf('class="overview'), html.indexOf('data-region="'));
  const dots = [...ov.matchAll(/<span class="dot[^"]*"[^>]*tabindex="0"[^>]*>\s*<b[^>]*>([^<]+)<\/b>/g)].map(m => m[1]);
  assert.equal(dots.length, 20, dots.join(', '));
  assert.ok(dots.includes('Zermatt') && dots.includes('Verbier · 4 Vallées'));
});

test('the lede names the watch and sits on its own full-width line', () => {
  assert.match(html, /recorded on a Garmin Forerunner 935/);
  assert.doesNotMatch(html, /recorded on a watch/);
});

test('the Swiss detail map sits between the overview and Region I, every resort named', () => {
  const ov = html.indexOf('class="overview'), det = html.indexOf('<section class="detail"'), first = html.indexOf('data-region="');
  assert.ok(ov < det && det < first, `${ov} ${det} ${first}`);
  const block = html.slice(det, first);
  for (const name of ['Zermatt', 'Verbier · 4 Vallées', 'Meiringen-Hasliberg', 'Gstaad']) assert.match(block, new RegExp(`>${name}<`));
  assert.match(html.slice(ov, det), /class="detail-box"/);
});

test('phones get the lighter terrain through <picture>', () => {
  const sources = html.match(/<source media="\(max-width: 767px\)" srcset="\/ski\/[^"]+-m\.svg"/g) || [];
  assert.equal(sources.length, 16 + 2);
});
