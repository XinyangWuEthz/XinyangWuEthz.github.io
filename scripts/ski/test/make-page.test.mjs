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
  for (const label of ['PDF', 'SVG', 'JPG']) assert.ok(text.includes(`>${label}<`), label);
  assert.doesNotMatch(html, /Maps only|name="dl-kind"|id="download-panel/);
});

test('an empty search result has a place to say so, read out when it changes', () => {
  const none = html.match(/<p[^>]*id="resort-none"[^>]*>/)?.[0];
  assert.ok(none, 'no-results note');
  assert.match(none, /aria-live="polite"/);
  const sheets = [...html.matchAll(/href="(\/_astro\/[^"]+\.css)"/g)].map(m => read(`dist${m[1]}`));
  const css = [...sheets, ...(html.match(/<style[\s\S]*?<\/style>/g) ?? [])].join('\n');
  const rule = css.match(/\.none[^{]*:empty\s*\{[^}]*\}/)?.[0] ?? '';
  assert.ok(rule, 'the empty rule is found');
  assert.doesNotMatch(rule, /display:\s*none/, 'stays in the accessibility tree while empty');
});

test('the status list announces changes politely', () =>
  assert.match(html.match(/<ul[^>]*id="resort-status"[^>]*>/)?.[0] ?? '', /aria-live="polite"/));

test('no overview status row: the Mountains row is made by the script', () => {
  assert.doesNotMatch(text, /Overview/i);
  assert.doesNotMatch(html, /id="[^"]*overview[^"]*"/i);
});

test('it has a place for the download notes', () => assert.match(html, /<p[^>]*id="download-note"[^>]*aria-live="polite"/));

test('downloads start disabled: nothing is composed without a resort', () => {
  const button = html.match(/<button[^>]*id="download"[^>]*>/)?.[0];
  assert.ok(button, 'download button');
  assert.match(button, /\sdisabled/);
});

test('for SVG it says how to keep the fonts in an editor', () => {
  const note = html.match(/<p[^>]*id="font-note"[^>]*>[\s\S]*?<\/p>/)?.[0];
  assert.ok(note, 'font note');
  assert.match(note.match(/<p[^>]*>/)[0], /\shidden/, 'hidden: PDF is the default format');
  assert.ok(text.includes('In Illustrator or Inkscape, install IBM Plex Sans and Fondamento (both free), or use the PDF.'));
});

test('it states what the map servers see', () =>
  assert.ok(text.includes('Your choices and files stay in this browser. The map data servers see which areas are drawn.')));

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

test('paper: phone first, then twelve print sizes in three groups, A2 selected', () => {
  const select = html.match(/<select[^>]*id="paper"[^>]*>[\s\S]*?<\/select>/)?.[0];
  assert.ok(select, 'paper select');
  assert.deepEqual([...select.matchAll(/<optgroup label="([^"]+)"/g)].map(m => m[1]), ['Screen', 'A sizes', 'Centimetres', 'Inches']);
  const options = [...select.matchAll(/<option[^>]*>/g)].map(m => m[0]);
  assert.equal(options.length, 13);
  assert.match(options[0], /value="phone"/);
  assert.deepEqual(options.filter(o => /\sselected/.test(o)).map(o => o.match(/value="([^"]+)"/)[1]), ['A2']);
});

test('orientation: portrait or landscape, portrait checked', () => {
  const radios = [...html.matchAll(/<input[^>]*name="orientation"[^>]*>/g)].map(m => m[0]);
  assert.deepEqual(radios.map(r => r.match(/value="([^"]+)"/)[1]), ['portrait', 'landscape']);
  assert.match(radios[0], /\schecked/);
});

test('formats: PDF, JPG, SVG, PDF checked; no PNG', () => {
  const radios = [...html.matchAll(/<input[^>]*name="dl-format"[^>]*>/g)].map(m => m[0]);
  assert.deepEqual(radios.map(r => r.match(/value="([^"]+)"/)[1]), ['pdf', 'jpg', 'svg']);
  assert.match(radios[0], /\schecked/);
  assert.ok(text.includes('>PDF<'));
  const section = html.match(/<section[^>]*aria-label="Download"[^>]*>[\s\S]*?<\/section>/)?.[0];
  assert.ok(section, 'downloads section');
  assert.doesNotMatch(section, /png/i);
});

test('the sharpness line is read out when it changes', () =>
  assert.match(html.match(/<p[^>]*id="sharpness"[^>]*>/)?.[0] ?? '', /aria-live="polite"/));

test('the portrait hint and the phone note say it plainly', () => {
  const hint = html.match(/<p[^>]*id="cramped-note"[^>]*>([\s\S]*?)<\/p>/);
  assert.ok(hint, 'portrait hint');
  assert.match(hint[0], /\shidden/);
  assert.equal(hint[1].trim(), 'Portrait gives these maps more room.');
  assert.ok(text.includes('On a phone the JPG and PDF are smaller (about 16 megapixels). Download the SVG to print it large.'));
});

test('each format has a place for its size, empty until a resort is picked', () => {
  const labels = [...html.matchAll(/<label[^>]*>(?:(?!<\/label>)[\s\S])*name="dl-format"[\s\S]*?<\/label>/g)].map(m => m[0]);
  assert.equal(labels.length, 3);
  for (const [i, f] of ['pdf', 'jpg', 'svg'].entries()) {
    assert.ok(labels[i].includes(`value="${f}"`), f);
    assert.match(labels[i], new RegExp(`<span class="size" data-size="${f}"[^>]*></span>`));
  }
});

test('your days: a drop area with a file picker, the list, Clear all and a note that is read out', () => {
  assert.match(html, /<[a-z]+[^>]*id="days-drop"/);
  const input = html.match(/<input[^>]*id="days-input"[^>]*>/)?.[0] ?? '';
  assert.match(input, /type="file"/);
  assert.match(input, /\smultiple/);
  assert.match(input, /accept="\.gpx,\.fit,\.csv,\.gz"/);
  assert.match(html, /<label[^>]*for="days-input"[^>]*>choose files<\/label>/);
  assert.match(html, /<ul[^>]*id="days-list"/);
  assert.match(html, /<div[^>]*id="days-order-field"[^>]*\shidden/);
  assert.match(html, /<label[^>]*for="days-order"[^>]*>Day order<\/label>/);
  const sort = html.match(/<select[^>]*id="days-order"[^>]*>([\s\S]*?)<\/select>/)?.[1] ?? '';
  assert.deepEqual([...sort.matchAll(/<option value="([^"]+)"/g)].map(m => m[1]), ['oldest', 'newest', 'file']);
  assert.match(sort, /<option value="" disabled hidden[^>]*>Sort by…<\/option>/);
  assert.match(html.match(/<button[^>]*id="days-clear"[^>]*>/)?.[0] ?? '', /\shidden/);
  assert.match(html.match(/<p[^>]*id="days-note"[^>]*>/)?.[0] ?? '', /aria-live="polite"/);
  for (const t of ['Your days', 'Drop GPX, FIT or CSV files here, or', 'Export them from your watch or Strava. Folders work too.',
    'A Garmin activity CSV adds only its numbers, no runs on the map.']) assert.ok(text.includes(t), t);
});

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

test('the words are changed on the preview: a hint under it, and no separate list of names', () => {
  assert.match(html.match(/<p[^>]*id="edit-hint"[^>]*>/)?.[0] ?? '', /\shidden/, 'hidden until a resort is picked');
  assert.ok(text.includes('Click any text on the poster to change it.'));
  assert.doesNotMatch(html, /Names on the maps|poster-names/);
  const preview = html.match(/<div[^>]*id="poster-preview"[^>]*>/)?.[0] ?? '';
  assert.doesNotMatch(preview, /role="img"/, 'an image would hide its texts from the keyboard and screen readers');
});
