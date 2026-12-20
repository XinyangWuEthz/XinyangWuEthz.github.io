// Checks on the built poster tool page (run `npm run build` first).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ATTRIBUTION } from '../../../src/lib/atlas/compose.mjs';

const PAGE = 'dist/ski/make/index.html';
const read = f => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '');
const html = read(PAGE);
const home = read('dist/index.html');
// Astro escapes text content; compare against the decoded page.
const text = html.replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"');

test('the page is built at /ski/make/', () => assert.ok(fs.existsSync(PAGE), `${PAGE} is missing`));

test('it uses the Ski Atlas look', () => assert.match(html, /<body[^>]*class="ski-page"/));

test('it has the resort search', () => {
  assert.match(html, /<input[^>]*id="resort-search"[^>]*>/);
  assert.match(html.match(/<input[^>]*id="resort-search"[^>]*>/)?.[0] ?? '', /type="search"/);
  assert.match(html, /role="listbox"[^>]*id="resort-results"|id="resort-results"[^>]*role="listbox"/);
});

test('it has the editable title, the preview and the downloads', () => {
  assert.match(html, /<input[^>]*id="poster-title"/);
  assert.match(html, /id="poster-preview"/);
  for (const label of ['Poster', 'Maps only', 'SVG', 'PNG']) assert.ok(text.includes(`>${label}<`), label);
});

test('downloads start disabled: nothing is composed without a resort', () => {
  const button = html.match(/<button[^>]*id="download"[^>]*>/)?.[0];
  assert.ok(button, 'download button');
  assert.match(button, /\sdisabled/);
});

test('it states what the map servers see', () =>
  assert.ok(text.includes('Your choices stay in this browser. The map data servers see which areas are drawn.')));

test('it credits OpenStreetMap, OpenSkiMap and the terrain sources', () => assert.ok(text.includes(ATTRIBUTION)));

test('the resort index is published next to it', () => {
  const index = JSON.parse(read('dist/ski/make/resorts.json') || '{}');
  assert.ok(Array.isArray(index.resorts) && index.resorts.length > 1000);
});

test('not in the header nav', () => {
  const header = home.match(/<header[\s\S]*?<\/header>/)?.[0];
  assert.ok(header, 'homepage header');
  assert.doesNotMatch(header, /\/ski\/make\//);
});

test('no Chinese text on the page', () => assert.doesNotMatch(html, /[\u3000-\u303f\u4e00-\u9fff\uff00-\uffef]/));
