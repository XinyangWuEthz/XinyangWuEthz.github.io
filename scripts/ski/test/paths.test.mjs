import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toPathD } from '../../../src/lib/atlas/paths.mjs';

test('rounds and joins', () => assert.equal(toPathD([[0, 0], [10.04, 5.06]]), 'M0 0L10 5.1'));
test('drops near points but keeps the last', () => assert.equal(toPathD([[0, 0], [0.3, 0], [0.5, 0]]), 'M0 0L0.5 0'));
test('empty for one point', () => assert.equal(toPathD([[1, 1]]), ''));
