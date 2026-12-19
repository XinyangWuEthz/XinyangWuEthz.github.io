// Content hashes of the pipeline's output, to prove a refactor changes nothing.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

function walk(path, out) {
  if (statSync(path).isDirectory()) {
    for (const name of readdirSync(path)) walk(join(path, name), out);
  } else out.push(path);
}

// Hash every file under each root (a root may itself be a file). Keys are paths
// relative to the root's parent, with forward slashes, sorted.
export function hashTree(roots) {
  const entries = [];
  for (const root of roots) {
    const files = [];
    walk(root, files);
    const base = dirname(resolve(root));
    for (const f of files) {
      const rel = relative(base, resolve(f)).split(sep).join('/');
      entries.push([rel, createHash('sha256').update(readFileSync(f)).digest('hex')]);
    }
  }
  entries.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  return Object.fromEntries(entries);
}

export function diffSnapshots(a, b) {
  const changed = [], missing = [], extra = [];
  for (const k of Object.keys(a)) {
    if (!(k in b)) missing.push(k);
    else if (a[k] !== b[k]) changed.push(k);
  }
  for (const k of Object.keys(b)) if (!(k in a)) extra.push(k);
  return { changed: changed.sort(), missing: missing.sort(), extra: extra.sort() };
}

const ROOTS = ['src/data/ski/atlas.json', 'public/ski'];

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, file] = process.argv.slice(2);
  if (!file || !['write', 'check'].includes(cmd)) {
    console.error('usage: snapshot.mjs write|check <file>');
    process.exit(2);
  }
  const now = hashTree(ROOTS);
  if (cmd === 'write') {
    writeFileSync(file, JSON.stringify(now, null, 2) + '\n');
    console.log(`wrote ${Object.keys(now).length} hashes to ${basename(file)}`);
  } else {
    const diff = diffSnapshots(JSON.parse(readFileSync(file, 'utf8')), now);
    const n = diff.changed.length + diff.missing.length + diff.extra.length;
    if (n) {
      for (const [k, v] of Object.entries(diff)) for (const p of v) console.log(`${k}: ${p}`);
      process.exit(1);
    }
    console.log('snapshot identical');
  }
}
