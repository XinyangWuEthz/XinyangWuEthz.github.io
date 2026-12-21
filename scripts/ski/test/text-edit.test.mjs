// The pure parts of the preview's text editor (src/lib/atlas/browser/textEdit.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inputLeft, maxLetters, nearestBox } from '../../../src/lib/atlas/browser/textEdit.mjs';

const box = (left, top, w, h) => ({ left, top, right: left + w, bottom: top + h });

test('a click takes the nearest text within reach, and the smaller of two that share the point', () => {
  const boxes = [box(0, 0, 100, 10), box(0, 20, 100, 10), box(40, 2, 10, 6)];
  assert.equal(nearestBox(boxes, 10, 5, 5), 0);
  assert.equal(nearestBox(boxes, 10, 17, 5), 1);
  assert.equal(nearestBox(boxes, 45, 5, 5), 2);
  assert.equal(nearestBox(boxes, 10, 40, 5), -1);
  assert.equal(nearestBox([], 0, 0, 5), -1);
});

test('the input grows from the text\'s anchor and stays on the sheet', () => {
  const at = { left: 100, right: 140 };
  assert.equal(inputLeft(at, 60, 'start', 500), 100);
  assert.equal(inputLeft(at, 60, 'middle', 500), 90);
  assert.equal(inputLeft(at, 60, 'end', 500), 80);
  assert.equal(inputLeft(at, 450, 'start', 500), 50);
  assert.equal(inputLeft(at, 450, 'end', 500), 0);
});

test('a text has a length limit by kind, never below what it has', () => {
  assert.equal(maxLetters('title', 'x'), 120);
  assert.equal(maxLetters('byline', 'x'), 48);
  assert.equal(maxLetters('day:panel:1,2,3,4', 'x'), 80);
  assert.equal(maxLetters('numeral:panel:1,2,3,4', 'I'), 8);
  assert.equal(maxLetters('legend:Lift', 'Lift'), 40);
  assert.equal(maxLetters('name:abc', 'x'.repeat(95)), 95);
});
