import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ridgeLayout } from '../../../src/components/ski/ridgeLayout.mjs';

const region = (id, days, descent, highest) => ({ id, stats: { days, descent, highest } });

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
