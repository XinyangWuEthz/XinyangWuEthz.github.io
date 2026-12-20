// Usage: npm run ski:resorts -- --in <ski_areas.geojson> --out <resorts.json> --date YYYY-MM-DD
import fs from 'node:fs';
import path from 'node:path';
import { buildIndex } from './resort-index.mjs';

const args = process.argv.slice(2);
const opt = name => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const input = opt('in'), out = opt('out'), date = opt('date');
if (!input || !out || !/^\d{4}-\d{2}-\d{2}$/.test(date ?? '')) {
  console.error('usage: ski:resorts -- --in <ski_areas.geojson> --out <resorts.json> --date YYYY-MM-DD');
  process.exit(1);
}
const index = buildIndex(JSON.parse(fs.readFileSync(input, 'utf8')), date);
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(index));
console.log(`${index.resorts.length} resorts, ${fs.statSync(out).size} bytes -> ${out}`);
