import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const LIB = new URL('../../../src/lib/atlas/', import.meta.url).pathname;
const FILES = ['style', 'project', 'paths', 'lines', 'render', 'segments', 'panels', 'overview', 'labels', 'terrain', 'ridge', 'names', 'search', 'overpass', 'pistes', 'poster', 'layout', 'compose', 'browser/tiles', 'browser/cache', 'browser/worker', 'browser/ridgeJob', 'browser/raster', 'browser/app', 'paper', 'pdf', 'sizes', 'days', 'match', 'tracks', 'browser/files', 'browser/dayList', 'browser/textEdit'];

const walk = dir => fs.readdirSync(dir, { withFileTypes: true })
  .flatMap(d => d.isDirectory() ? walk(path.join(dir, d.name)) : [path.join(dir, d.name)]);

test('the pure modules live in src/lib/atlas', () => {
  for (const f of FILES) assert.ok(fs.existsSync(path.join(LIB, `${f}.mjs`)), `${f}.mjs is missing`);
});

test('src/lib/atlas imports no Node, file-system or build-config code', () => {
  const bad = /from ['"](node:|fs['"]|path['"]|pngjs|sharp)|scripts\/ski|config\.mjs/;
  const files = fs.existsSync(LIB) ? walk(LIB).filter(f => f.endsWith('.mjs')) : [];
  for (const f of files) {
    const hit = fs.readFileSync(f, 'utf8').split('\n').find(l => bad.test(l));
    assert.equal(hit, undefined, `${f}: ${hit}`);
  }
});
