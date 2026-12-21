import { test } from 'node:test';
import assert from 'node:assert/strict';
import { layoutMaps, layoutPoster } from '../../../src/lib/atlas/layout.mjs';
import { pageFor } from '../../../src/lib/atlas/paper.mjs';
import { defaultTitle, planPoster, posterSvg, previewSvg } from '../../../src/lib/atlas/browser/app.mjs';

const phone = pageFor('phone');
const atlas = pageFor('phone', 'portrait', 'atlas');
const square = { w: 1, h: 1 };
const right = b => b.x + b.w, bottom = b => b.y + b.h;
const inside = (a, b) => a.x >= b.x - 0.02 && a.y >= b.y - 0.02 && right(a) <= right(b) + 0.02 && bottom(a) <= bottom(b) + 0.02;

test('phone poster fits 1–9 maps, with each caption beside or above its map and no overlapping blocks', () => {
  for (let n = 1; n <= 9; n++) {
    const panels = Array.from({ length: n }, (_, i) => ({ w: [1, 0.6, 1.6][i % 3], h: 1 }));
    const l = layoutPoster({ panels, band: { count: n }, page: phone });
    const blocks = [l.title, l.band, l.stats, ...l.cells, l.legend, l.attribution];
    for (const [i, a] of blocks.entries()) {
      assert.ok(inside(a, { x: 0, y: 0, ...phone }));
      for (const b of blocks.slice(i + 1)) assert.ok(right(a) <= b.x + 0.02 || bottom(a) <= b.y + 0.02, `${n} maps, block ${i}`);
    }
    assert.deepEqual(l.cells.map(c => c.index), panels.map((_, i) => i));
    assert.equal(l.band.slots.length, n);
    assert.equal(l.cells.filter(c => c.y === l.cells[0].y).length, n <= 3 ? 1 : n <= 6 ? 2 : 3);
    for (const c of l.cells) {
      assert.ok(inside(c.caption, c) && inside(c.map, c));
      assert.ok(Math.abs(c.map.w / c.map.h - panels[c.index].w) < 0.001);
      if (n === 2 || n === 3) assert.ok(right(c.caption) <= c.map.x + 0.02);
      else assert.ok(bottom(c.caption) <= c.map.y + 0.02);
    }
    if (n === 1) assert.ok(l.cells[0].map.w > 700);
  }
});

const three = { panels: [square, square, square], band: { count: 3 } };
test('Atlas alternates the three route maps without moving their captions out of their rows', () => {
  const { cells } = layoutPoster({ ...three, page: atlas });
  for (const c of cells) {
    assert.ok(inside(c.caption, c) && inside(c.map, c));
    assert.ok(c.index === 1 ? right(c.map) <= c.caption.x : right(c.caption) <= c.map.x);
  }
});

test('three square maps fill three full-width rows between the phone statistics and key', () => {
  const { stats, cells, legend } = layoutPoster({ ...three, page: phone });
  let y = bottom(stats);
  for (const c of cells) {
    assert.ok(c.w >= 0.85 * phone.w && c.caption.w >= 400 && c.map.w >= 300);
    assert.ok(c.map.y - y < 40);
    y = bottom(c.map);
  }
  assert.ok(legend.y - y < 40);
});

test('print posters and maps-only exports keep the ordinary sheet layout', () => {
  const paper = pageFor('A2');
  assert.deepEqual(layoutPoster({ ...three, page: paper }), layoutPoster(three));
  for (const only of [undefined, 1]) {
    const maps = page => layoutMaps({ ...three, page, only });
    assert.deepEqual(maps(phone), maps({ w: phone.w, h: phone.h }));
  }
});

const picks = ['West', 'East'].map((id, i) => ({
  id, name: id, country: 'Austria', at: [10 + i, 47], box: [9.9 + i, 46.9, 10.1 + i, 47.1], top: 3200, km: { easy: 40 },
}));
const day = (id, distance, descent, date = '2026-01-01') => ({ id, date, resorts: [id], totals: { distance, descent } });
const days = [day('West', 50740, 11240), day('East', 74040, 14240), day('Other', 9000, 1200, '2026-01-02')];
const draw = (days, page = phone) => posterSvg({
  plan: planPoster(picks, days), days, page, terrain: new Map(), pistes: new Map(), title: 'Season', fonts: { plex: '', fondamento: '' },
});

test('Atlas opens with just the optional centred byline and the original Plex title', () => {
  const opts = { plan: planPoster(picks), page: atlas, terrain: new Map(), pistes: new Map(), title: 'Season' };
  const svg = previewSvg({ ...opts, byline: 'X & Y' });
  assert.match(svg, /<g font-family="'IBM Plex Sans', sans-serif">/);
  assert.match(svg, /<g font-family="[^"]+"><text [^>]*text-anchor="middle"[^>]*>X &amp; Y<\/text><text [^>]*font-weight="400"[^>]*>Season<\/text>/);
  assert.match(previewSvg(opts), /<g font-family="[^"]+"><text [^>]*font-weight="400"[^>]*>Season<\/text>/);
  assert.ok(!previewSvg({ ...opts, page: phone, byline: 'Xinyang' }).includes('XINYANG'));
});

test('Stats keeps light titles and regular resort captions across phone and print layouts', () => {
  for (const page of [phone, pageFor('A2'), pageFor('A2', 'landscape')]) {
    for (const selected of [picks.slice(0, 1), picks]) for (const records of [[], days]) {
      const args = { plan: planPoster(selected, records), page, days: records, title: 'Season', terrain: new Map(), pistes: new Map() };
      const svg = previewSvg(args);
      assert.match(svg, /<text [^>]*font-weight="350"[^>]*data-text="title"/);
      assert.equal([...svg.matchAll(/<text [^>]*font-weight="400"[^>]*data-text="name:/g)].length, selected.length);
    }
  }
});

test('phone totals count selected dates once and round distance and descent only after summing', () => {
  const svg = draw(days);
  assert.match(svg, />SKI DAY<\/text><text [^>]+>1<\/text>/);
  assert.match(svg, />DISTANCE<\/text><text [^>]+>124\.8<tspan [^>]+>km<\/tspan>/);
  assert.match(svg, />DESCENT<\/text><text [^>]+>25\u2009500<tspan [^>]+>m<\/tspan>/);
  assert.match(draw(days, pageFor('A2')), /2 resorts · 80 km of pistes/);
});

test('a phone poster with incomplete personal totals shows resort statistics', () => {
  const svg = draw([days[0]]);
  assert.match(svg, />RESORTS<\/text><text [^>]+>2<\/text>/);
  assert.match(svg, />PISTES<\/text><text [^>]+>80<tspan [^>]+>km<\/tspan>/);
  assert.match(svg, />HIGHEST POINT<\/text><text [^>]+>3\u2009200<tspan [^>]+>m<\/tspan>/);
  assert.ok(!svg.includes('>SKI DAY<'));
});

test('short automatic phone titles use only selected days, and custom text survives export', () => {
  assert.equal(defaultTitle(picks, phone, days), 'My Ski Season');
  assert.equal(defaultTitle(picks, phone, [days[2]]), 'Ski Atlas');
  assert.equal(defaultTitle(picks, pageFor('A2'), days), 'West · East');
  const opts = { plan: planPoster(picks), page: phone, title: 'A < B & C', terrain: new Map(), pistes: new Map() };
  const svg = posterSvg({ ...opts, fonts: { plex: '', fondamento: '' } });
  assert.ok(svg.includes('>A &lt; B &amp; C<'));
  const preview = previewSvg(opts);
  assert.match(preview, /data-text="title" data-value="A &lt; B &amp; C"/);
  assert.doesNotMatch(svg, /data-(?:text|value)=/);
  assert.equal(preview.replace(/ data-(?:text|value)="[^"]*"/g, ''), svg.replace(/<style>[\s\S]*?<\/style>/, ''));
});

test('phone terrain and lines zoom together, keeping outlying lift and run points inside the crop', () => {
  const point = (lon, lat) => ({ lon, lat });
  const drawn = {
    runs: [[point(10.07, 46.99), point(10.08, 47)]],
    lifts: [[point(10.08, 47), point(10.095, 47.01)]],
  };
  const selected = [{ ...days[0], drawn }], plan = planPoster(picks.slice(0, 1), selected);
  const opts = { plan, days: selected, title: 'West', terrain: new Map(), pistes: new Map(), memo: new Map() };
  const views = svg => [...svg.matchAll(/<svg x="[^>]*viewBox="([^"]+)"/g)].map(m => m[1].split(' ').map(Number));
  const svg = previewSvg({ ...opts, page: phone });
  const [terrain, lines] = views(svg), { w, h } = plan.panels[0];
  assert.deepEqual(terrain, lines);
  const [x, y, width, height] = lines;
  assert.ok(width < w && height < h && x >= 0 && y >= 0 && x + width <= w + 0.01 && y + height <= h + 0.01);
  const lineLayer = svg.slice(svg.lastIndexOf('<svg x=')).split('</svg>')[0];
  const points = [...lineLayer.matchAll(/[ML]([\d.]+) ([\d.]+)/g)];
  assert.equal(points.length, 4);
  for (const [, px, py] of points) assert.ok(+px >= x && +px <= x + width && +py >= y && +py <= y + height);
  assert.deepEqual(views(previewSvg({ ...opts, page: pageFor('A2') })), [[0, 0, w, h], [0, 0, w, h]]);
});
