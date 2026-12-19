import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickPeaks } from '../peaks.mjs';

const frame = { w: 500, h: 400 };

test('keeps the highest peaks inside the inset frame', () => {
  const c = [
    { name: 'Edge', alt: 4000, x: 20, y: 200 },
    { name: 'A', alt: 3500, x: 250, y: 200 },
    { name: 'B', alt: 3000, x: 100, y: 100 },
  ];
  assert.deepEqual(pickPeaks(c, frame).map(p => p.name), ['A', 'B']);
});

test('skips a lower peak too close to a kept one', () => {
  const c = [
    { name: 'High', alt: 3500, x: 250, y: 200 },
    { name: 'Shoulder', alt: 3400, x: 280, y: 210 },
    { name: 'Far', alt: 3000, x: 400, y: 300 },
  ];
  assert.deepEqual(pickPeaks(c, frame).map(p => p.name), ['High', 'Far']);
});

test('at most four', () => {
  const c = Array.from({ length: 8 }, (_, k) => ({ name: `P${k}`, alt: 3000 - k, x: 70 + k * 50, y: 80 + (k % 2) * 200 }));
  assert.equal(pickPeaks(c, frame).length, 4);
});

test('drops a peak whose phone label would cover a resort label', () => {
  const c = [
    { name: 'Coverer', alt: 3500, x: 150, y: 202 },
    { name: 'Clear', alt: 3000, x: 150, y: 330 },
  ];
  const resorts = [{ name: 'Resort Village', x: 120, y: 200 }];
  assert.deepEqual(pickPeaks(c, frame, { avoid: resorts, pxPerUnit: 0.5 }).map(p => p.name), ['Clear']);
});

test('drops a peak whose label would cover a kept peak label', () => {
  const c = [
    { name: 'Long Peak Name', alt: 3500, x: 100, y: 200 },
    { name: 'Neighbour', alt: 3400, x: 250, y: 205 },
  ];
  assert.deepEqual(pickPeaks(c, frame, { pxPerUnit: 0.5 }).map(p => p.name), ['Long Peak Name']);
});
