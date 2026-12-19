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
