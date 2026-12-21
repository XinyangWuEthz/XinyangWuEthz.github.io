// Reading dropped files, in Node: File, DecompressionStream and Response are the same APIs as the browser's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { FitEncoder, FitBaseType as T } from 'fit-file-parser/encoder';
import { isTrackFile, readDays, droppedFiles, activityNumber } from '../../../src/lib/atlas/browser/files.mjs';
import { REASONS } from '../../../src/lib/atlas/days.mjs';
import { skiPoints, gpx } from './ski-day.mjs';
import { csv } from './ski-csv.mjs';

const unreadable = { days: [], reason: REASONS.unreadable };
const noFit = () => { throw new Error('the FIT library was loaded'); };

// A FIT activity: file_id, one record per point, one session.
function fitBytes(points, { sport = 13, distance = 12500.5, descent = 2200 } = {}) {
  const enc = new FitEncoder(), time = t => FitEncoder.toFitTimestamp(new Date(t * 1000));
  const semi = deg => Math.round(deg * 2 ** 31 / 180), f = (number, size, baseType, value) => ({ number, size, baseType, value });
  enc.writeMessage(0, [f(0, 1, T.Enum, 4), f(4, 4, T.Uint32, time(points[0].t))]);
  for (const p of points) {
    enc.writeMessage(20, [f(253, 4, T.Uint32, time(p.t)), f(0, 4, T.Sint32, semi(p.lat)), f(1, 4, T.Sint32, semi(p.lon)),
      f(2, 2, T.Uint16, Math.round((p.alt + 500) * 5))]);
  }
  enc.writeMessage(18, [f(253, 4, T.Uint32, time(points.at(-1).t)), f(2, 4, T.Uint32, time(points[0].t)), f(5, 1, T.Enum, sport),
    f(9, 4, T.Uint32, Math.round(distance * 100)), f(23, 2, T.Uint16, descent)]);
  return enc.close();
}

test('GPX and FIT files, zipped with gzip or not, in any case', () => {
  for (const n of ['a.gpx', 'b.FIT', 'c.gpx.gz', 'D.Fit.GZ', 'e.csv', 'F.CSV.gz']) assert.ok(isTrackFile(n), n);
  for (const n of ['a.jpg', 'gpx', 'a.gpx.zip', 'a.gz', 'a.tcx', '.DS_Store', 'a.gpx.bak']) assert.ok(!isTrackFile(n), n);
});

test('a GPX file and its gzip give the same day, without the FIT library', async () => {
  const text = gpx(skiPoints(), 'alpine_ski');
  const plain = await readDays(new File([text], 'day.gpx'), { loadFit: noFit });
  assert.equal(plain.reason, null);
  assert.equal(plain.days.length, 1);
  assert.deepEqual(await readDays(new File([gzipSync(text)], 'DAY.GPX.GZ'), { loadFit: noFit }), plain);
});

test('a FIT file gives one day with the watch\'s totals, gzipped too', async () => {
  const pts = skiPoints(), bytes = fitBytes(pts);
  for (const file of [new File([bytes], 'day.fit'), new File([gzipSync(bytes)], 'day.fit.gz')]) {
    const { days, reason } = await readDays(file);
    assert.equal(reason, null);
    assert.equal(days.length, 1);
    assert.deepEqual(days[0].totals, { distance: 12500.5, descent: 2200 });
    assert.equal(days[0].points.length, pts.length);
    assert.equal(days[0].date, '2026-01-12');
    assert.ok(Math.abs(days[0].points[9].lat - pts[9].lat) < 1e-6 && Math.abs(days[0].points[9].alt - pts[9].alt) < 0.2);
  }
  assert.deepEqual(await readDays(new File([fitBytes(pts, { sport: 1 })], 'run.fit')), { days: [], reason: REASONS.notSki });
});

test('files that cannot be read give the reason, never an error', async () => {
  const gz = gzipSync(gpx(skiPoints()));
  assert.deepEqual(await readDays(new File([gz.subarray(0, gz.length >> 1)], 'cut.gpx.gz')), unreadable);
  const junk = Uint8Array.from({ length: 500 }, (_, k) => (k * 97 + 13) % 256);
  assert.deepEqual(await readDays(new File([junk], 'junk.fit')), unreadable);
  assert.deepEqual(await readDays(new File([], 'empty.fit')), unreadable);
  assert.deepEqual(await readDays(new File([fitBytes(skiPoints())], 'a.fit'), { loadFit: async () => { throw new Error('offline'); } }), unreadable);
  assert.deepEqual(await readDays({ name: 'gone.gpx', arrayBuffer: async () => { throw new Error('gone'); } }), unreadable);
});

// ---- drops: fake file system entries, as Chrome, Firefox and Safari give them ------------------------------------
const fileEntry = name => ({ isFile: true, isDirectory: false, name, file: ok => ok(new File(['x'], name)) });
const dirEntry = (name, entries, batch = 100) => ({
  isFile: false, isDirectory: true, name,
  createReader: () => { let at = 0; return { readEntries: ok => { const b = entries.slice(at, at + batch); at += b.length; setTimeout(ok, 0, b); } }; },
});
// like a real DataTransfer, items is only filled during the drop event
const transfer = entries => {
  const dt = { items: entries.map(e => ({ kind: 'file', webkitGetAsEntry: () => e })), files: [] };
  queueMicrotask(() => { dt.items = []; });
  return dt;
};
const names = files => files.map(f => f.name);

test('a folder is read to the end', async () => {
  const many = Array.from({ length: 230 }, (_, k) => fileEntry(`${k}.gpx`));
  assert.equal((await droppedFiles(transfer([dirEntry('season', many)]))).length, 230);
});

test('several items and nested folders, all taken before the drop event ends', async () => {
  const files = await droppedFiles(transfer([fileEntry('a.gpx'), dirEntry('x', [fileEntry('b.fit'), dirEntry('y', [fileEntry('c.jpg')])]), fileEntry('d.gpx')]));
  assert.deepEqual(names(files), ['a.gpx', 'b.fit', 'c.jpg', 'd.gpx']);
});

test('a file that cannot be opened is still listed, so it can be reported', async () => {
  const locked = { ...fileEntry('locked.gpx'), file: (ok, fail) => fail(new Error('denied')) };
  const files = await droppedFiles(transfer([locked, fileEntry('a.gpx')]));
  assert.deepEqual(names(files), ['locked.gpx', 'a.gpx']);
  assert.deepEqual(await readDays(files[0]), unreadable);
});

test('a folder that stops answering is named after the files it did give', async () => {
  const broken = { ...dirEntry('season', []), createReader: () => {
    let asked = 0;
    return { readEntries: (ok, fail) => (asked++ ? fail(new Error('unplugged')) : ok([fileEntry('a.gpx'), fileEntry('b.gpx')])) };
  } };
  const files = await droppedFiles(transfer([broken, fileEntry('c.gpx')]));
  assert.deepEqual(names(files), ['a.gpx', 'b.gpx', 'season', 'c.gpx']);
  assert.deepEqual(await readDays(files[2]), { days: [], reason: REASONS.folder });
});

test('without entries, the plain file list; dropped text gives nothing', async () => {
  const a = new File(['x'], 'a.gpx');
  assert.deepEqual(await droppedFiles({ items: [{ kind: 'file', getAsFile: () => a }], files: [a] }), [a]);
  assert.deepEqual(await droppedFiles({ files: [a] }), [a]);
  assert.deepEqual(await droppedFiles({ items: [{ kind: 'string' }], files: [] }), []);
});

test('a Garmin CSV gives its totals and no day, gzipped too; another CSV says why not', async () => {
  const totals = { days: [], reason: null, totals: { distance: 7500, descent: 1900 } };
  assert.deepEqual(await readDays(new File([csv()], 'activity_1.csv'), { loadFit: noFit }), totals);
  assert.deepEqual(await readDays(new File([gzipSync(csv())], 'a.csv.gz'), { loadFit: noFit }), totals);
  assert.deepEqual(await readDays(new File(['name,age\nx,3\n'], 'other.csv')), { days: [], reason: REASONS.notGarmin });
  assert.deepEqual(await readDays(new File([], 'empty.csv')), { days: [], reason: REASONS.notGarmin });
});

test('the activity number is found in the names Garmin gives its exports', () => {
  for (const n of ['activity_12345678901.csv', 'activity_12345678901 (1).csv', 'activity_12345678901.gpx', '12345678901_ACTIVITY.fit', '12345678901.fit.gz']) {
    assert.equal(activityNumber(n), '12345678901', n);
  }
  for (const n of ['day.gpx', '2026-01-12.csv', '20260112_ski.fit', 'activity_12.csv']) assert.equal(activityNumber(n), null, n);
});
