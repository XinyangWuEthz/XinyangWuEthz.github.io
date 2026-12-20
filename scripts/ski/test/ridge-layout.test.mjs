import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ridgeLayout } from '../../../src/components/ski/ridgeLayout.mjs';

const region = (id, days, descent, highest, distance = 0) => ({ id, stats: { days, descent, highest, distance } });

test('the opening region follows its id across reordering and new records', () => {
  const preferred = region('mattertal-saastal', 12, 74439, 3529);
  const other = region('another', 14, 120000, 4010);
  for (const regions of [[preferred, other], [other, preferred]]) {
    assert.deepEqual(ridgeLayout(regions).filter(p => p.featured).map(p => p.region), [preferred]);
  }
});

test('the fallback is the highest point, independent of days or daily descent', () => {
  const a = region('a', 12, 74439, 3529);
  const b = region('b', 6, 53600, 3201);
  const [first, second] = ridgeLayout([a, b]);
  assert.equal(first.mean, 6203);
  assert.equal(second.mean, 8933);
  assert.equal(first.featured, true);
  assert.equal(second.descent, 1);
  assert.equal(first.highest, 1);
  assert.ok(first.descent < second.descent && first.highest > second.highest);
  // Another day and a new region can change both the order and the scale.
  const next = ridgeLayout([region('b', 13, 60000, 3201), a, region('c', 1, 12000, 4020)]);
  assert.deepEqual(next.map(p => p.region.id), ['b', 'a', 'c']);
  assert.equal(next[0].mean, 4615);
  assert.ok(next[1].descent < first.descent && next[1].highest < first.highest);
  assert.equal(next[2].featured, true);
  assert.equal(next[2].highest, 1);
  for (const [i, p] of next.entries()) {
    for (const other of [next[i - 1], next[i + 1]].filter(Boolean)) {
      const distance = (p.weight + other.weight) / 2;
      assert.ok(0.45 * p.width * p.weight < distance);
    }
  }
});

test('distance compares unrounded kilometres per ski day, independent of total distance', () => {
  const moreTotal = region('a', 4, 20000, 3400, 90001);
  const moreDaily = region('b', 2, 8000, 3200, 60000);
  const [a, b] = ridgeLayout([moreTotal, moreDaily]);
  assert.equal(a.dailyKm, 22.50025);
  assert.equal(b.dailyKm, 30);
  assert.equal(a.distance, a.dailyKm / b.dailyKm);
  assert.equal(b.distance, 1);
  assert.equal(a.featured, true);
  assert.equal(a.descent, 1);
});

test('zero days and zero distances yield zero without flattening a short day', () => {
  const none = region('a', 0, 0, 2000, 500);
  const [a, b] = ridgeLayout([none, region('b', 1, 0, 2000)]);
  for (const p of [a, b]) {
    assert.equal(p.dailyKm, 0);
    assert.equal(p.distance, 0);
  }
  const [, short] = ridgeLayout([none, region('c', 1, 100, 2000, 500)]);
  assert.equal(short.dailyKm, 0.5);
  assert.equal(short.distance, 1);
});

test('single, tied and growing sets stay bounded with one default selection', () => {
  assert.deepEqual(ridgeLayout([]), []);
  for (const n of [1, 2, 10, 24]) {
    const layout = ridgeLayout(Array.from({ length: n }, (_, i) => region(String(i), i + 1, 0, 1200)));
    assert.equal(layout.filter(p => p.featured).length, 1);
    for (const p of layout) {
      assert.ok(p.descent >= 0 && p.descent <= 1);
      assert.ok(p.highest >= 0 && p.highest <= 1);
      assert.ok(Number.isFinite(p.weight) && p.weight >= 1);
    }
  }
});
