// The list of dropped files behind the page's "Your days", without a DOM; synthetic tracks only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayList } from '../../../src/lib/atlas/browser/dayList.mjs';
import { mergePicks } from '../../../src/lib/atlas/browser/app.mjs';
import { REASONS } from '../../../src/lib/atlas/days.mjs';
import { skiPoints, gpx } from './ski-day.mjs';
import { csv } from './ski-csv.mjs';

const A = { id: 'a', name: 'Alpha', at: [7.7, 46.005], box: [7.6, 45.95, 7.8, 46.05] };
const B = { id: 'b', name: 'Beta', at: [7.75, 46.05], box: [7.5, 45.9, 7.9, 46.1] };   // holds Alpha
const C = { id: 'c', name: 'Gamma', at: [10, 47.005], box: [9.9, 46.95, 10.1, 47.05] };
const INDEX = [A, B, C];
const at = (d, h = 9) => Date.UTC(2026, 0, d, h) / 1000;
const file = (name, o, type = 'alpine_ski') => new File([gpx(skiPoints(o), type)], name);
const hike = () => new File([gpx(skiPoints(), 'hiking')], 'walk.gpx');

function list(resorts = async () => INDEX) {
  const seen = [];
  const l = dayList({ resorts, onChange: () => seen.push({ rows: l.rows().length, busy: l.busy() }) });
  return { l, seen };
}

test('two files give two days, one after the other, each reported', async () => {
  const { l, seen } = list();
  await l.add([file('one.gpx', { t0: at(12) }), file('two.gpx', { lon: 10, lat: 47, t0: at(13) })]);
  assert.deepEqual(l.rows().map(({ file, date, resortIds, options, reason }) => ({ file, date, resortIds, options, reason })), [
    { file: 'one.gpx', date: '2026-01-12', resortIds: ['a'], options: ['a', 'b'], reason: undefined },
    { file: 'two.gpx', date: '2026-01-13', resortIds: ['c'], options: ['c'], reason: undefined },
  ]);
  assert.ok(seen.some(s => s.rows === 1) && seen.some(s => s.rows === 2), 'a change after each file');
  assert.deepEqual(seen.find(s => s.rows === 1).busy, { done: 1, total: 2 });
  assert.equal(l.busy(), null);
  assert.equal(seen.at(-1).busy, null, 'the end is reported too');
  const days = l.days();
  assert.deepEqual(days.map(d => [d.id, d.resorts]), l.rows().map(r => [r.id, r.resortIds]));
  assert.ok(days.every(d => d.drawn.runs.length && d.full.runs.length), 'prepared for drawing');
});

test('left-out files are listed with their reason and add no day', async () => {
  const { l } = list();
  await l.add([file('one.gpx'), file('copy.gpx'), hike(), new File(['x'], 'bad.gpx'), file('sea.gpx', { lon: -30, lat: 40, t0: at(20) })]);
  assert.deepEqual(l.rows().map(r => [r.file, r.reason]), [
    ['one.gpx', undefined], ['copy.gpx', REASONS.duplicate], ['walk.gpx', REASONS.notSki], ['bad.gpx', REASONS.unreadable], ['sea.gpx', REASONS.noResort],
  ]);
  assert.equal(l.days().length, 1);
});

test('a folder that could not be read to the end gets a row, not a place among the ignored files', async () => {
  const { l } = list();
  await l.add([file('one.gpx'), { name: 'season', unfinished: true }, new File(['x'], 'a.jpg')]);
  assert.deepEqual(l.rows().map(r => [r.file, r.reason]), [['one.gpx', undefined], ['season', REASONS.folder]]);
  assert.deepEqual([l.ignored(), l.days().length, l.busy()], [1, 1, null]);
});

test('a listed day does not keep an object for every point', async () => {
  const { l } = list();
  await l.add([file('one.gpx', { laps: 20 })]);
  const seen = new Set(), visit = o => {
    if (!o || typeof o !== 'object' || seen.has(o)) return;
    seen.add(o);
    if (!ArrayBuffer.isView(o)) Object.values(o).forEach(visit);
  };
  visit(l.days());
  assert.ok(seen.size < 300, `${seen.size} objects for ${skiPoints({ laps: 20 }).length} points`);
  await l.add([file('copy.gpx', { laps: 20 })]);
  assert.equal(l.rows()[1].reason, REASONS.duplicate, 'still known when it comes again');
});

test('files of other kinds are only counted', async () => {
  const { l } = list();
  await l.add(['a.jpg', 'b.jpg', 'c.jpg'].map(n => new File(['x'], n)));
  assert.deepEqual([l.rows(), l.ignored(), l.busy()], [[], 3, null]);
});

test('a day can be moved to another resort that holds it, and removed', async () => {
  const { l, seen } = list();
  await l.add([file('one.gpx')]);
  const [{ id }] = l.rows(), before = seen.length;
  l.setResort(id, 'b');
  assert.deepEqual(l.rows()[0].resortIds, ['b']);
  assert.deepEqual(l.days()[0].resorts, ['b']);
  l.setResort(id, 'c');
  assert.deepEqual(l.days()[0].resorts, ['b'], 'only to a resort on offer');
  l.remove(id);
  assert.deepEqual([l.rows(), l.days()], [[], []]);
  assert.equal(seen.length, before + 2);
  await l.add([file('one.gpx')]);
  assert.equal(l.rows()[0].reason, undefined, 'a removed day can come back');
  assert.notEqual(l.rows()[0].id, id, 'under a new id');
});

test('clearing stops a read under way; what is added next is read', async () => {
  const { l } = list();
  const first = l.add([1, 2, 3, 4].map(d => file(`${d}.gpx`, { t0: at(d) })).concat(new File(['x'], 'a.jpg')));
  await new Promise(r => { const wait = () => (l.rows().length ? r() : setTimeout(wait, 0)); wait(); });
  l.clear();
  assert.deepEqual([l.rows(), l.ignored(), l.busy()], [[], 0, null]);
  const second = l.add([file('new.gpx', { t0: at(9) })]);
  assert.deepEqual(l.busy(), { done: 0, total: 1 });
  await Promise.all([first, second]);
  assert.deepEqual(l.rows().map(r => r.file), ['new.gpx']);
});

test('files dropped while others are read join the queue', async () => {
  const { l, seen } = list();
  await Promise.all([l.add([file('1.gpx', { t0: at(1) })]), l.add([file('2.gpx', { t0: at(2) }), file('1b.gpx', { t0: at(1) })])]);
  assert.deepEqual(l.rows().map(r => [r.file, r.reason]), [['1.gpx', undefined], ['2.gpx', undefined], ['1b.gpx', REASONS.duplicate]]);
  assert.equal(Math.max(...seen.map(s => s.busy?.total ?? 0)), 3);
});

test('files dropped before the resort index has loaded wait for it', async () => {
  let ready;
  const { l } = list(() => new Promise(r => { ready = () => r(INDEX); }));
  const done = l.add([file('one.gpx')]);
  await new Promise(r => setTimeout(r, 20));
  assert.deepEqual([l.rows().length, l.busy()], [0, { done: 0, total: 1 }]);
  ready();
  await done;
  assert.deepEqual(l.rows()[0].resortIds, ['a']);
});

test('without a resort index the files are not read, and the list is not stuck', async () => {
  const { l } = list(async () => { throw new Error('offline'); });
  await l.add([file('one.gpx')]);
  assert.deepEqual([l.rows(), l.busy()], [[], null]);
});

// ---- a Garmin CSV: numbers only, placed by hand ---------------------------------------------------------------
const csvFile = (name = 'activity_12345678901.csv') => new File([csv()], name);

test('a CSV is listed with its numbers and is a day once it has a date and a resort', async () => {
  const { l } = list();
  await l.add([csvFile()]);
  const [row] = l.rows();
  assert.deepEqual([row.file, row.totals, row.date, row.resortIds, row.reason],
    ['activity_12345678901.csv', { distance: 7500, descent: 1900 }, null, [], undefined]);
  l.place(row.id, { date: '2026-01-12', resortId: null });
  assert.deepEqual(l.days(), [], 'no resort yet');
  l.place(row.id, { date: null, resortId: 'c' });
  assert.deepEqual(l.days(), [], 'no date yet');
  l.place(row.id, { date: '2026-01-12', resortId: 'c' });
  assert.deepEqual(l.days().map(({ id, ...d }) => d), [{ date: '2026-01-12', resorts: ['c'], totals: { distance: 7500, descent: 1900 } }]);
  l.place(row.id, { date: null, resortId: 'c' });
  assert.deepEqual(l.days(), [], 'a date taken away takes the day away');
});

test('another date or resort is another content: the id a map is remembered by changes', async () => {
  const { l } = list();
  await l.add([csvFile(), file('one.gpx')]);
  const [{ id }, track] = l.rows(), idOn = date => { l.place(id, { date, resortId: 'c' }); return l.days()[0].id; };
  assert.notEqual(idOn('2026-01-12'), idOn('2026-01-13'));
  assert.equal(new Set(l.days().map(d => d.id)).size, 2);
  l.place(track.id, { date: '2026-02-01', resortId: 'c' });
  assert.deepEqual([l.rows()[1].date, l.rows()[1].resortIds], ['2026-01-12', ['a']], 'a recording is not placed by hand');
});

test('the recording of the same activity wins over its CSV, in either order; a second CSV is the first again', async () => {
  const states = async files => { const { l } = list(); await l.add(files); return l.rows().map(r => [r.file, r.reason]); };
  const track = file('activity_12345678901.gpx'), other = file('activity_99945678901.gpx');
  const kept = ['activity_12345678901.gpx', undefined], out = ['activity_12345678901.csv', REASONS.duplicate];
  assert.deepEqual(await states([track, csvFile()]), [kept, out]);
  assert.deepEqual(await states([csvFile(), track]), [kept, out]);
  assert.deepEqual(await states([csvFile(), other]), [[out[0], undefined], ['activity_99945678901.gpx', undefined]]);
  assert.deepEqual(await states([csvFile(), csvFile('activity_12345678901 (1).csv')]), [[out[0], undefined], ['activity_12345678901 (1).csv', REASONS.duplicate]]);
  assert.deepEqual(await states([csvFile('a.csv'), csvFile('b.csv')]), [['a.csv', undefined], ['b.csv', undefined]], 'without a number they cannot be told apart');
});

test('a recording that is left out does not push out its CSV', async () => {
  const { l } = list();
  await l.add([csvFile(), file('activity_12345678901.gpx', { lon: -30, lat: 40 })]);
  assert.deepEqual(l.rows().map(r => r.reason), [undefined, REASONS.noResort]);
  const again = list().l;
  await again.add([file('activity_12345678901.gpx', { lon: -30, lat: 40 }), csvFile()]);
  assert.deepEqual(again.rows().map(r => r.reason), [REASONS.noResort, undefined]);
});

// ---- the picks the days make -------------------------------------------------------------------------------
const byId = new Map(INDEX.map(r => [r.id, r]));
const day = (date, ...resorts) => ({ date, resorts });
const merge = o => { const r = mergePicks({ picks: [], manual: new Set(), dismissed: new Set(), days: [], byId, ...o }); return { ...r, picks: r.picks.map(p => p.id) }; };

test('days add their resorts after the picks already shown, in order of first date', () => {
  assert.deepEqual(merge({ days: [day('2026-01-03', 'a'), day('2026-01-01', 'c')] }).picks, ['c', 'a']);
  assert.deepEqual(merge({ picks: [B, A], manual: new Set(['b']), days: [day('2026-01-03', 'a'), day('2026-01-01', 'c')] }).picks, ['b', 'a', 'c']);
});

test('a resort picked by hand joins those shown, before the ones the days add', () => {
  assert.deepEqual(merge({ manual: new Set(['b']) }).picks, ['b']);
  assert.deepEqual(merge({ picks: [C], manual: new Set(['b']), days: [day('2026-01-01', 'c'), day('2026-01-02', 'a')] }).picks, ['c', 'b', 'a']);
});

test('a resort goes with its last day, unless it was picked by hand', () => {
  assert.deepEqual(merge({ picks: [A, C], manual: new Set(['c']), days: [] }).picks, ['c']);
});

test('a removed chip stays away while its days are listed; without days there is nothing to remember', () => {
  const o = { picks: [C], dismissed: new Set(['a', 'b']), days: [day('2026-01-01', 'a'), day('2026-01-02', 'c')] };
  const r = merge(o);
  assert.deepEqual(r.picks, ['c']);
  assert.deepEqual([...r.dismissed], ['a'], 'b has no days: dropping some later adds it');
});

test('past nine, the resorts left out are named', () => {
  const many = Array.from({ length: 11 }, (_, i) => ({ id: `r${i}`, name: `R${i}` }));
  const r = mergePicks({ picks: [], manual: new Set(), dismissed: new Set(), byId: new Map(many.map(m => [m.id, m])), days: many.map((m, i) => day(`2026-01-${10 + i}`, m.id)) });
  assert.equal(r.picks.length, 9);
  assert.deepEqual(r.left.map(x => x.name), ['R9', 'R10']);
});
