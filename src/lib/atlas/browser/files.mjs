// The visitor's recordings, read in the browser and never sent anywhere: .gpx and .fit files, gzipped or not (Strava
// exports .fit.gz and .gpx.gz), dropped, picked, or inside dropped folders.
import { daysFromGpx, daysFromFit, REASONS } from '../days.mjs';

const TRACK_FILE = /\.(gpx|fit)(\.gz)?$/i;
export const isTrackFile = name => TRACK_FILE.test(name);

// The parser is large, so it is fetched only when a FIT file is read.
const loadFitParser = () => import('fit-file-parser');

async function parseFit(bytes, loadFit) {
  const mod = await loadFit();
  const FitParser = mod.default?.default ?? mod.default;
  // the options the Atlas build reads its own recordings with
  return new FitParser({ force: true, lengthUnit: 'm', mode: 'list' }).parseAsync(bytes);
}

/** One file → { days, reason } as daysFromGpx / daysFromFit. Never rejects: whatever goes wrong is REASONS.unreadable. */
export async function readDays(file, { loadFit = loadFitParser } = {}) {
  if (file.unfinished) return { days: [], reason: REASONS.folder };
  try {
    const [, kind, gz] = file.name.match(TRACK_FILE);
    let bytes = await file.arrayBuffer();
    if (gz) bytes = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    return kind.toLowerCase() === 'gpx' ? daysFromGpx(new TextDecoder().decode(bytes)) : daysFromFit(await parseFit(bytes, loadFit));
  } catch {
    return { days: [], reason: REASONS.unreadable };
  }
}

// ---- drops -----------------------------------------------------------------------------------------------
// An entry the browser cannot open becomes an empty file of its name, so the list can say it could not be read.
const openEntry = entry => new Promise(resolve => entry.file(resolve, () => resolve(new File([], entry.name))));

async function walk(entry) {
  if (entry.isFile) return [await openEntry(entry)];
  const reader = entry.createReader(), out = [];
  // readEntries gives at most 100 at a time; an empty answer is the end. A folder that fails before it leaves a
  // stand-in of its name, so the list can say that files may be missing.
  for (;;) {
    const batch = await new Promise(resolve => reader.readEntries(resolve, () => resolve(null)));
    if (!batch) return [...out, { name: entry.name, unfinished: true }];
    if (!batch.length) return out;
    for (const e of batch) out.push(...await walk(e));
  }
}

/** Every file of a drop, folders walked to any depth ({ name, unfinished } for one not read to the end). The
 *  DataTransfer is empty once the drop event has ended, so its items are taken before anything waits. */
export async function droppedFiles(dataTransfer) {
  const taken = [...(dataTransfer.items ?? [])].filter(i => i.kind === 'file')
    .map(i => i.webkitGetAsEntry?.() ?? i.getAsFile?.()).filter(Boolean);
  const sources = taken.length ? taken : [...(dataTransfer.files ?? [])];
  const out = [];
  for (const s of sources) out.push(...(s.createReader || s.file ? await walk(s) : [s]));
  return out;
}
