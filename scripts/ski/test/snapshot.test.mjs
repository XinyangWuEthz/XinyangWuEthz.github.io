import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { hashTree, diffSnapshots } from '../snapshot.mjs';

function makeTree() {
  const dir = mkdtempSync(join(tmpdir(), 'snap-'));
  const root = join(dir, 'root');
  mkdirSync(join(root, 'd'), { recursive: true });
  writeFileSync(join(root, 'a.txt'), 'hello');
  writeFileSync(join(root, 'd', 'b.txt'), 'world');
  return { dir, root };
}

test('snapshot detects a changed, a missing and an extra file', () => {
  const { dir, root } = makeTree();
  try {
    const before = hashTree([root]);
    assert.deepEqual(Object.keys(before), ['root/a.txt', 'root/d/b.txt']);
    writeFileSync(join(root, 'a.txt'), 'hellp');
    rmSync(join(root, 'd', 'b.txt'));
    writeFileSync(join(root, 'd', 'c.txt'), 'new');
    const after = hashTree([root]);
    assert.deepEqual(diffSnapshots(before, after), {
      changed: ['root/a.txt'],
      missing: ['root/d/b.txt'],
      extra: ['root/d/c.txt'],
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('identical trees give three empty arrays; a root may be a file', () => {
  const { dir, root } = makeTree();
  try {
    const roots = [root, join(root, 'a.txt')];
    assert.deepEqual(diffSnapshots(hashTree(roots), hashTree(roots)), {
      changed: [], missing: [], extra: [],
    });
    assert.ok('a.txt' in hashTree([join(root, 'a.txt')]));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
