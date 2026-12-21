// Checks on the built site (run `npm run build` first).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const html = fs.readFileSync('dist/ski/index.html', 'utf8');
const home = fs.readFileSync('dist/index.html', 'utf8');
const atlas = JSON.parse(fs.readFileSync('src/data/ski/atlas.json', 'utf8'));
const mapSection = map => html.split(`<section class="${map}"`)[1].split('</section>')[0];
const fmt = n => Math.round(n).toLocaleString('en-US').replaceAll(',', '\u2009');
const km = metres => (metres / 1000).toLocaleString('en-US', {
  minimumFractionDigits: 1, maximumFractionDigits: 1,
}).replaceAll(',', '\u2009');

test('the panorama and its directory follow the same order as the chapters', () => {
  assert.match(html, /<h1[^>]*>\s*Ski Atlas\s*<\/h1>/);
  const ids = atlas.regions.map(r => r.id);
  assert.deepEqual([...html.matchAll(/data-region="([^"]+)"/g)].map(m => m[1]), ids);
  const index = html.split('<section class="index"')[1].split('</section>')[0];
  assert.match(index, /data-view="daily"[^>]*>Daily descent/);
  assert.match(index, /data-view="distance" aria-pressed="false"[^>]*>Daily distance/);
  assert.match(index, /data-view="highest" aria-pressed="true"[^>]*>Highest point/);
  const featured = atlas.regions.find(r => r.id === 'mattertal-saastal') ??
    atlas.regions.reduce((a, b) => a.stats.highest >= b.stats.highest ? a : b);
  assert.ok(index.includes(`class="peak active" data-id="${featured.id}" aria-pressed="true"`));
  assert.ok(index.includes(`class="reading active" data-id="${featured.id}"`));
  for (const cls of ['ridge', 'readings']) {
    const block = index.split(`class="${cls}"`)[1];
    assert.deepEqual([...block.matchAll(/data-id="([^"]+)"/g)].slice(0, ids.length).map(m => m[1]), ids);
  }
  assert.equal((index.match(/data-id="/g) || []).length, ids.length * 2);
  const list = html.split('<ol class="legend"')[1].split('</ol>')[0];
  assert.deepEqual([...list.matchAll(/href="#r-([^"]+)"/g)].map(m => m[1]), ids);
  assert.deepEqual([...index.matchAll(/href="#r-([^"]+)"/g)].map(m => m[1]), ids);
  assert.ok(index.includes('href="#overview"'));
  for (const { id, stats, panels } of atlas.regions) {
    const entry = index.split(`href="#r-${id}"`)[1].split('</dl>')[0];
    for (const p of panels) assert.ok(entry.includes(`src="${p.tracks}"`), p.tracks);
    const values = entry.replace(/<[^>]+>/g, ' ').replace(/ +/g, ' ');
    assert.ok(values.includes('Days ' + stats.days + ' '), id);
    assert.ok(values.includes('Total descent ' + fmt(stats.descent) + ' m'), id);
    assert.ok(values.includes('Highest point ' + fmt(stats.highest) + ' m'), id);
    assert.ok(values.includes('Daily descent ' + fmt(stats.descent / stats.days) + ' m / day'), id);
    assert.ok(values.includes('Total distance ' + km(stats.distance) + ' km'), id);
    assert.ok(values.includes('Daily distance ' + km(stats.distance / stats.days) + ' km / day'), id);
    for (const suffix of ['.webp', '-silhouette.webp']) {
      const file = '/ski/ridges/' + id + suffix;
      assert.ok(index.includes(file), file);
      assert.ok(fs.statSync('dist' + file).size > 0, file);
    }
  }
});

test('the vertical ridge links each summit to its chapter in reading order', () => {
  const nav = html.split('<nav class="ridge-nav"')[1].split('</nav>')[0];
  const links = [...nav.matchAll(/<a href="#r-([^"]+)" aria-label="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)];
  assert.deepEqual(links.map(m => m[1]), atlas.regions.map(r => r.id));
  for (const [i, [, id, label, body]] of links.entries()) {
    const { numeral, name } = atlas.regions[i];
    assert.equal(label.replace(/&(?:amp|#38);/g, '&'), `${numeral} ${name}`);
    assert.ok(body.includes(`/ski/ridges/${id}.webp`));
    assert.match(body, /<polyline points="[\d, ]+"/);
  }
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

test('the overview and Western Swiss Alps display their own totals in the same order', () => {
  for (const [map, totals] of [['overview', atlas.totals], ['detail', atlas.detail.totals]]) {
    const section = mapSection(map);
    const list = section.match(/<dl class="totals"[^>]*>([\s\S]*?)<\/dl>/);
    assert.ok(list, map);
    const values = [...list[1].matchAll(/<d[td]\b[^>]*>([\s\S]*?)<\/d[td]>/g)]
      .map(([, value]) => value.replace(/<[^>]+>/g, ' ').replace(/[ \t\r\n]+/g, ' ').trim());
    assert.deepEqual(values, [
      'Days', String(totals.days), 'Regions', String(totals.regions),
      'Distance', km(totals.distance) + ' km', 'Descent', fmt(totals.descent) + ' m',
    ], map);
  }
});

test('both maps link each labelled resort to the right region', () => {
  for (const map of ['overview', 'detail']) {
    const section = mapSection(map);
    const dots = [...section.matchAll(/<a class="dot[^"]*"[^>]*href="#r-([^"]+)"[^>]*>\s*<b[^>]*>([^<]+)<\/b>/g)];
    assert.equal(dots.length, atlas[map].resorts.length);
    for (const resort of atlas[map].resorts) {
      const region = atlas.regions.find(r => r.resorts.includes(resort.name));
      assert.ok(dots.some(([, id, label]) => id === region.id && label === resort.name), resort.name);
    }
  }
});

test('the track caption follows the region list and the colophon credits the watch', () => {
  const legend = html.indexOf('<ol class="legend"');
  const caption = html.indexOf('<p class="lede"');
  const detail = html.indexOf('<section class="detail"');
  assert.ok(legend > 0 && html.indexOf('</ol>', legend) < caption && caption < detail);
  assert.match(html.slice(caption, detail), /My ski tracks in the Alps since [^<]+\. Darker blue marks the runs I keep coming back to\./);
  assert.doesNotMatch(html.slice(0, legend), /My ski tracks in the Alps/);
  const colophon = html.indexOf('<section class="colophon"');
  assert.ok(html.indexOf('<section class="index"') < html.indexOf('<section class="overview"'));
  assert.ok(colophon > html.lastIndexOf('data-region="'));
  const credits = html.slice(colophon);
  assert.match(credits, /Garmin Forerunner 935/);
  assert.match(credits, /href="https:\/\/github\.com\/[^"]+\/scripts\/ski"/);
  assert.match(credits, /href="#atlas-index"/);
});

test('each chapter has a stable anchor, a way back and an onward link', () => {
  const chapters = [...html.matchAll(/<section class="region" id="r-([^"]+)"[^>]*>([\s\S]*?)<\/section>/g)];
  assert.equal(chapters.length, atlas.regions.length);
  for (const [i, [, id, body]] of chapters.entries()) {
    const next = chapters[i + 1];
    assert.ok(body.includes(`id="r-${id}-title"`));
    assert.ok(body.includes('href="#overview"'));
    assert.ok(body.includes(next ? `href="#r-${next[1]}"` : 'href="#colophon"'));
  }
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(match => match[1]);
  for (const [, target] of html.matchAll(/href="#([^"]+)"/g)) {
    assert.equal(ids.filter(id => id === target).length, 1, target);
  }
});

test('the Swiss detail map sits between the overview and Region I, every resort named', () => {
  const ov = html.indexOf('class="overview'), det = html.indexOf('<section class="detail"'), first = html.indexOf('data-region="');
  assert.ok(ov < det && det < first, `${ov} ${det} ${first}`);
  const block = html.slice(det, first);
  for (const name of ['Zermatt', 'Verbier · 4 Vallées', 'Meiringen-Hasliberg', 'Gstaad']) assert.match(block, new RegExp(`>${name}<`));
  assert.match(html.slice(ov, det), /class="detail-box"/);
  assert.match(html.slice(ov, det), /href="#swiss-west"/);
});

test('phones get the lighter terrain through <picture>', () => {
  const sources = html.match(/<source media="\(max-width: 767px\)" srcset="\/ski\/[^"]+\.terrain-m\.svg"/g) || [];
  assert.equal(sources.length, atlas.regions.flatMap(r => r.panels).length + 2);
});

test('all maps and preview thumbnails pair phone tracks with their desktop fallback', () => {
  const trackPicture = /<picture\b[^>]*>\s*<source\b[^>]*media="\(max-width: 767px\)"[^>]*srcset="([^"]+\.tracks-m\.svg)"[^>]*>\s*<img\b[^>]*\bsrc="([^"]+)"[^>]*>\s*<\/picture>/g;
  const check = (block, maps) => {
    const pairs = [...block.matchAll(trackPicture)].map(([, phone, desktop]) => [phone, desktop]);
    assert.deepEqual(pairs, maps.map(m => [m.tracksPhone, m.tracks]));
  };
  const panels = atlas.regions.flatMap(r => r.panels);
  check(mapSection('index'), panels);
  check(mapSection('overview'), [atlas.overview]);
  check(mapSection('detail'), [atlas.detail]);
  check(html.slice(html.indexOf('<section class="region"')), panels);
});

test('the colophon links to the poster tool, which stays out of the header nav', () => {
  const colophon = html.slice(html.indexOf('<section class="colophon"'));
  const nav = colophon.match(/<nav[\s\S]*?<\/nav>/)[0];
  assert.match(nav, /<a href="\/ski\/make\/"[^>]*>Make one for the resorts you have skied →<\/a>/);
  assert.doesNotMatch(home.match(/<header[\s\S]*?<\/header>/)[0], /\/ski\/make\//);
});
