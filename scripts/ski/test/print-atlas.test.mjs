import { test } from 'node:test';
import assert from 'node:assert/strict';
import { layoutPoster } from '../../../src/lib/atlas/layout.mjs';
import { PAPER_SIZES, pageFor } from '../../../src/lib/atlas/paper.mjs';
import { layoutFor, planPoster, posterSvg, previewSvg, ridgeKey } from '../../../src/lib/atlas/browser/app.mjs';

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
