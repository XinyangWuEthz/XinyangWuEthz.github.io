// Checks on the built page of the piste-poster tool (run `npm run build` first). The tool's own checks are in its package.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ATTRIBUTION } from 'piste-poster';

const PAGE = 'dist/ski/make/index.html';
const read = f => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '');
const html = read(PAGE);
const home = read('dist/index.html');
// Astro escapes text content; compare against the decoded page.
const text = html.replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"');

test('the page is built at /ski/make/', () => assert.ok(fs.existsSync(PAGE), `${PAGE} is missing`));

test('it uses the Ski Atlas look', () => assert.match(html, /<body[^>]*class="ski-page"/));

test('it credits OpenStreetMap, OpenSkiMap and the terrain sources', () => assert.ok(text.includes(ATTRIBUTION)));

test('the tool is in the page before any script runs, with the way to the atlas', () => {
  assert.match(html, /<main[^>]*id="poster"[^>]*class="piste-poster"/);
  assert.match(html, /id="poster-preview"/);
  assert.match(html, /<p class="lede">[^<]*<a href="\/ski\/">Ski Atlas<\/a>/);
});

test('the worker, the resort list and the fonts are published', () => {
  const files = fs.existsSync('dist/_astro') ? fs.readdirSync('dist/_astro') : [];
  assert.ok(files.some(f => /^worker.*\.js$/.test(f)), 'worker');
  const list = files.find(f => /^resorts.*\.json$/.test(f));
  assert.ok(list, 'resort list');
  assert.ok(JSON.parse(read(`dist/_astro/${list}`)).resorts.length > 1000);
  const js = files.filter(f => f.endsWith('.js')).map(f => read(`dist/_astro/${f}`)).join('\n');
  assert.ok(js.includes(list), 'the script asks for the list that was built');
  const fonts = [...new Set(js.match(/\/fonts\/[\w-]+\.woff2/g))];
  assert.equal(fonts.length, 3);
  for (const f of fonts) assert.ok(fs.existsSync(`dist${f}`), f);
});

test('not in the header nav', () => {
  const header = home.match(/<header[\s\S]*?<\/header>/)?.[0];
  assert.ok(header, 'homepage header');
  assert.doesNotMatch(header, /\/ski\/make\//);
});

test('no Chinese text on the page', () => assert.doesNotMatch(html, /[\u3000-\u303f\u4e00-\u9fff\uff00-\uffef]/));

test('the FIT library is in a chunk of its own, not loaded with the page', () => {
  const dir = 'dist/_astro', isFit = f => read(`${dir}/${f}`).includes('developer_data_id');
  const chunks = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith('.js')) : [];
  assert.ok(chunks.some(isFit), 'the library is built');
  // the page's scripts and everything they import statically
  const first = [...html.matchAll(/(?:src|href)="\/_astro\/([^"]+\.js)"/g)].map(m => m[1]), seen = new Set();
  assert.ok(first.length, 'the page has a script');
  for (const f of first) {
    if (seen.has(f)) continue;
    seen.add(f);
    for (const m of read(`${dir}/${f}`).matchAll(/(?:from|import)\s*"\.\/([^"]+\.js)"/g)) first.push(m[1]);
  }
  assert.deepEqual([...seen].filter(isFit), []);
});

