import { test } from 'node:test';
import assert from 'node:assert/strict';
import { layoutPoster } from '../../../src/lib/atlas/layout.mjs';
import { PAPER_SIZES, pageFor } from '../../../src/lib/atlas/paper.mjs';
import { layoutFor, planPoster, posterSvg, previewSvg, ridgeKey } from '../../../src/lib/atlas/browser/app.mjs';
import { reliefFrame, terrainSvg } from '../../../src/lib/atlas/terrain.mjs';

const eps = 0.04; // Coordinates and dimensions are independently rounded.
const leftOf = (a, b) => a.x + a.w <= b.x + eps;
const above = (a, b) => a.y + a.h <= b.y + eps;
const beside = (a, b) => leftOf(a, b) || leftOf(b, a);
const disjoint = (a, b) => beside(a, b) || above(a, b) || above(b, a);
const inside = (a, b) => a.w > 0 && a.h > 0 && a.x >= b.x - eps && a.y >= b.y - eps
  && a.x + a.w <= b.x + b.w + eps && a.y + a.h <= b.y + b.h + eps;

test('Atlas uses the same type and aligns each caption with its route in previews and files', () => {
  const picks = ['West', 'Central', 'East'].map((id, i) => ({
    id, name: id, country: 'Austria', at: [10 + i, 47], box: [9.9 + i, 46.9, 10.1 + i, 47.1], top: 3200,
  }));
  const days = picks.map(({ id }) => ({ id, date: '2026-02-01', resorts: [id], totals: { distance: 20000, descent: 4300 } }));
  const plan = planPoster(picks, days);
  const ridges = new Map(plan.panels.map(p => [ridgeKey(p), { png: 'data:,peak', name: 'Peak', alt: 3400 }]));
  for (const page of [pageFor('A2', 'portrait', 'atlas'), pageFor('16x20in', 'portrait', 'atlas'),
    pageFor('A2', 'landscape', 'atlas'), pageFor('phone', 'portrait', 'atlas')]) {
    const args = { plan, days, page, ridges, title: 'Alps', terrain: new Map(), pistes: new Map() };
    const { cells, stats } = layoutFor(plan, { page });
    const preview = previewSvg(args);
    const file = posterSvg({ ...args, fonts: { plex: '', fondamento: '' } });
    assert.equal(preview.replace(/ data-(?:text|value)="[^"]*"/g, ''), file.replace(/<style>[\s\S]*?<\/style>/, ''));
    assert.match(file, /<g font-family="'IBM Plex Sans', sans-serif">/);
    const rows = key => [...preview.matchAll(/<text [^>]+data-text="([^"]+)"[^>]*>/g)]
      .filter(m => m[1].split(':')[0] === key).map(m => m[0]);
    const y = tag => Number(tag.match(/ y="([^"]+)"/)[1]);
    const names = rows('name'), numerals = rows('numeral');
    assert.equal(names.length, 3);
    assert.equal(numerals.length, 3, 'no extra numerals in the summary');
    assert.equal(rows('stats').length, 1);
    assert.ok(y(rows('stats')[0]) > stats.y && y(rows('stats')[0]) < stats.y + stats.h);
    for (const { index, map, caption } of cells) {
      assert.match(names[index], /font-weight="500"[^>]*fill="#1B1D21"/);
      assert.match(numerals[index], /font-family="Fondamento, serif"[^>]*fill="#1B1D21"/);
      assert.match(rows('sub')[index], /fill="#6e6f6b"/);
      if (page.orientation === 'portrait') {
        const middle = (y(names[index]) + y(rows('day')[index])) / 2;
        assert.ok(Math.abs(middle - (map.y + map.h / 2)) < map.h * 0.07);
      } else {
        assert.ok(above(caption, map) && Math.abs(caption.x + caption.w / 2 - map.x - map.w / 2) < eps);
      }
    }
  }
});

test('Atlas reveals terrain beyond alternating routes at the same map scale and origin', () => {
  const picks = [10, 11, 12].map(lon => ({
    id: String(lon), name: 'Test', country: 'Austria', at: [lon, 47], box: [lon - 0.1, 46.9, lon + 0.1, 47.1], top: 3200,
  }));
  const days = picks.map(({ id, at: [lon] }) => ({
    id, date: '2026-02-01', resorts: [id], totals: { distance: 2000, descent: 400 },
    drawn: { runs: [[{ lon, lat: 47 }, { lon: lon + 0.02, lat: 47.01 }]], lifts: [] },
  }));
  const plan = planPoster(picks, days);
  const terrain = new Map(plan.panels.map(p => {
    const { core } = reliefFrame(p);
    return [p.key, terrainSvg({ core, w: p.w + 2 * core.x, h: p.h + 2 * core.y, contours: '', shadeHref: '', fade: { inset: 15, blur: 8 } })];
  }));
  const ridges = new Map(plan.panels.map(p => [ridgeKey(p), { png: 'data:,peak' }]));
  const args = { plan, days, title: 'Alps', terrain, ridges, pistes: new Map(), fonts: { plex: '', fondamento: '' } };
  for (const page of [pageFor('A2', 'portrait', 'atlas'), pageFor('phone', 'portrait', 'atlas')]) {
    const { cells, stats, legend } = layoutFor(plan, { page });
    const file = posterSvg({ ...args, page });
    // Only the relief gets the curved feather, leaving the routes sharp.
    assert.equal([...file.matchAll(/<g filter="url\(#poster-p\d+-edge\)"><path [^>]*d="M[^"]+C[^"]+Z"\/><\/g><\/mask>/g)].length, cells.length);
    assert.doesNotMatch(file, /<radialGradient id="poster-p\d+-edge"/);
    const layers = [...file.matchAll(/<svg x="([^"]+)" y="([^"]+)" width="([^"]+)" height="([^"]+)" viewBox="([^"]+)"/g)]
      .map(([, x, y, w, h, view]) => ({ x: +x, y: +y, w: +w, h: +h, view: view.split(' ').map(Number) }));
    for (const { index, map, caption } of cells) {
      const ground = layers[index * 2], line = layers[index * 2 + 1];
      assert.ok(inside(line, map) && inside(map, line));
      assert.ok(inside(map, ground) && ground.w > map.w && ground.h > map.h);
      assert.ok(beside(ground, caption) && above(stats, ground) && above(ground, legend));
      assert.ok(file.includes(`mask="url(#poster-p${index}t-wide)"`));
      const project = ({ x, y, w, h, view: [vx, vy, vw, vh] }, px, py) => [x + (px - vx) * w / vw, y + (py - vy) * h / vh];
      for (const point of [[0, 0], [plan.panels[index].w, plan.panels[index].h]]) {
        const a = project(ground, ...point), b = project(line, ...point);
        assert.ok(Math.abs(a[0] - b[0]) < eps && Math.abs(a[1] - b[1]) < eps);
      }
    }
  }
  const stats = posterSvg({ ...args, page: pageFor('phone') });
  assert.match(stats, /<radialGradient id="poster-p0-edge"/);
  assert.match(stats, /mask="url\(#poster-p0t-fade\)"/);
  assert.doesNotMatch(stats, /mask="url\(#poster-p\dt-wide\)"/);
});

for (const orientation of ['portrait', 'landscape']) {
  test(`Atlas print geometry for 1–9 maps on every ${orientation} sheet`, () => {
    for (const { id } of PAPER_SIZES.filter(s => s.mm)) {
      const page = pageFor(id, orientation, 'atlas');
      assert.equal(page.design, 'atlas');
      for (let n = 1; n <= 9; n++) {
        const label = `${id} ${orientation}, ${n} maps`;
        const panels = Array.from({ length: n }, (_, i) => ({ w: [100, 60, 160][i % 3], h: 100, hasDays: i % 2 === 0 }));
        const { title, stats, band, cells, legend, attribution } = layoutPoster({ page, panels, band: { count: n } });
        const blocks = [title, stats, band, ...cells, legend, attribution];
        for (const [i, block] of blocks.entries()) {
          assert.ok(inside(block, { x: 0, y: 0, ...page }), `${label}, block ${i} outside sheet`);
          for (let j = 0; j < i; j++) assert.ok(disjoint(block, blocks[j]), `${label}, blocks ${i} and ${j} overlap`);
        }

        // The silhouettes may bleed beyond the paper, but the summits must stay visible.
        assert.equal(band.slots.length, n, label);
        for (const s of band.slots) {
          const x = s.x + s.w / 2;
          assert.ok(s.w > 0 && s.h > 0 && x > 0 && x < page.w && s.y >= 0 && s.y < page.h, label);
        }
        assert.deepEqual(cells.map(c => c.index), panels.map((_, i) => i), label);
        for (const c of cells) {
          const { map, caption, index } = c, p = panels[index];
          assert.ok(inside(map, c) && inside(caption, c) && disjoint(map, caption), `${label}, cell ${index}`);
          assert.ok(Math.abs(map.w - map.h * p.w / p.h) <= eps, `${label}, distorted map ${index}`);
          if (orientation === 'portrait' && (n === 2 || n === 3)) {
            assert.ok(index % 2 ? leftOf(map, caption) : leftOf(caption, map), `${label}, caption ${index}`);
            if (index) assert.ok(above(cells[index - 1], c), label);
          }
        }

        const rows = new Set(cells.map(c => c.y)).size;
        if (orientation === 'landscape' && n === 1) assert.ok(beside(band, cells[0]), `${label}, split composition`);
        if (orientation === 'landscape' && n === 3) assert.equal(rows, 1, label);
        if (n > 3) assert.ok(rows > 1 && rows < n, `${label}, expected a grid`);
      }
    }
  });
}
