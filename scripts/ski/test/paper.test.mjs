import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PAPER_SIZES, DEFAULT_PAPER, pageFor, sizeLabel, printDpi, sharpnessLine, fileSuffix, formatsFor } from '../../../src/lib/atlas/paper.mjs';

test('twelve paper sizes in three groups and a phone screen, A2 by default', () => {
  assert.equal(PAPER_SIZES.length, 13);
  assert.deepEqual([...new Set(PAPER_SIZES.map(p => p.group))], ['a', 'cm', 'in', 'screen']);
  assert.deepEqual(PAPER_SIZES.at(-1), { id: 'phone', group: 'screen', label: 'Phone · 1080 × 1920', px: [1080, 1920] });
  assert.equal(DEFAULT_PAPER, 'A2');
  assert.deepEqual(PAPER_SIZES.find(p => p.id === '11x14in').mm, [279.4, 355.6]);
  assert.equal(PAPER_SIZES.find(p => p.id === '30x40cm').label, '30 × 40 cm');
});

test('A2 portrait is exactly the poster page today', () => {
  assert.deepEqual(pageFor('A2'), { w: 1000, h: 1414.2, mm: { w: 420, h: 594 }, id: 'A2', orientation: 'portrait' });
});

test('landscape swaps the page and the millimetres', () => {
  const p = pageFor('A2', 'landscape');
  assert.equal(p.w, 1414.2);
  assert.equal(p.h, 1000);
  assert.deepEqual(p.mm, { w: 594, h: 420 });
});

test('other sizes keep a short side of 1000 and their own proportions', () => {
  assert.equal(pageFor('50x70cm').h, 1400);
  assert.equal(pageFor('18x24in').h, 1333.3);
  assert.equal(pageFor('24x36in', 'landscape').w, 1500);
});

test('an unknown size throws', () => {
  assert.throws(() => pageFor('B5'));
});

test('size labels name A sizes and their centimetres, others as they are', () => {
  assert.equal(sizeLabel(pageFor('A2')), 'A2 · 42 × 59.4 cm');
  assert.equal(sizeLabel(pageFor('A2', 'landscape')), 'A2 · 59.4 × 42 cm');
  assert.equal(sizeLabel(pageFor('18x24in')), '18 × 24 in');
  assert.equal(sizeLabel(pageFor('50x70cm', 'landscape')), '70 × 50 cm');
});

test('printDpi is the long side in pixels over the long side in inches', () => {
  assert.equal(printDpi(7016, pageFor('A2')), 300);
});

test('the sharpness line gives size, pixels and dpi', () => {
  assert.equal(sharpnessLine(pageFor('A2'), { width: 4961, height: 7016 }), 'A2 · 42 × 59.4 cm · 4\u2009961 × 7\u2009016 px · 300 dpi');
});

test('below 150 dpi the line warns', () => {
  assert.ok(sharpnessLine(pageFor('A1'), { width: 3363, height: 4757 }).endsWith(' · 144 dpi · may look soft up close'));
});

test('SVG is vector', () => {
  assert.equal(sharpnessLine(pageFor('A3'), null), 'A3 · 29.7 × 42 cm · vector');
});

test('file suffix names the size and a landscape sheet', () => {
  assert.equal(fileSuffix(pageFor('50x70cm', 'landscape')), '-50x70cm-landscape');
  assert.equal(fileSuffix(pageFor('A2')), '-A2');
});

test('the phone screen is a portrait page in pixels, whatever the orientation', () => {
  const p = pageFor('phone', 'landscape');
  assert.deepEqual(p, { w: 1000, h: 1777.8, px: { w: 1080, h: 1920 }, id: 'phone', orientation: 'portrait' });
  assert.equal(sharpnessLine(p, { width: 1080, height: 1920 }), 'Phone · 1080 × 1920 px');
  assert.equal(sharpnessLine(p, null), 'Phone · 1080 × 1920 px');
  assert.equal(fileSuffix(p), '-phone');
});

test('paper offers PDF, JPG and SVG; the phone screen no PDF', () => {
  assert.deepEqual(formatsFor(pageFor('phone')), ['jpg', 'svg']);
  assert.deepEqual(formatsFor(pageFor('A4')), ['pdf', 'jpg', 'svg']);
});
