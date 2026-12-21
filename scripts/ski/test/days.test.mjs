// Reading ski days from GPX text and parsed FIT data, on synthetic tracks only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { REASONS, localDate, daysFromGpx, daysFromFit, isDuplicate, skiTotals, pointsFromFit, totalsFromCsv } from '../../../src/lib/atlas/days.mjs';
import { splitRunsLifts } from '../../../src/lib/atlas/segments.mjs';
import { skiPoints, gpx } from './ski-day.mjs';
import { csv } from './ski-csv.mjs';

const utc = (...a) => Date.UTC(...a) / 1000;
const one = r => { assert.equal(r.reason, null); assert.equal(r.days.length, 1); return r.days[0]; };
const notSki = r => assert.deepEqual(r, { days: [], reason: REASONS.notSki });
const unreadable = r => assert.deepEqual(r, { days: [], reason: REASONS.unreadable });
// 40 minutes up at 0.2 m/s, then down: a walk
const hike = Array.from({ length: 960 }, (_, k) => ({ lon: 7.7, lat: 46 + k * 1e-5, alt: 1500 + (k < 480 ? k : 960 - k), t: utc(2026, 0, 12, 9) + k * 5 }));

test('the reasons a file is left out', () => assert.deepEqual(REASONS, {
  unreadable: 'could not read', notSki: 'not a ski day', noResort: 'no resort found', duplicate: 'already added',
  folder: 'could not read the whole folder', notGarmin: 'not a Garmin ski activity',
}));

test('a GPX ski day', () => {
  const pts = skiPoints(), day = one(daysFromGpx(gpx(pts, 'alpine_ski')));
  assert.equal(day.date, '2026-01-12');
  assert.equal(day.totals, null);
  assert.equal(day.points.length, pts.length);
  assert.deepEqual(day.points[7], pts[7]);
});

test('not a ski day: another sport, or no lift and run', () => {
  notSki(daysFromGpx(gpx(skiPoints(), 'running')));
  notSki(daysFromGpx(gpx(skiPoints(), 'hiking')));
  notSki(daysFromGpx(gpx(hike)));
  notSki(daysFromGpx(gpx(hike, 'BackcountrySki')));
});

test('a missing, empty or numeric type leaves it to the track', () => {
  for (const type of [undefined, '', '9']) one(daysFromGpx(gpx(skiPoints(), type)));
});

test('two dates in one GPX give two days', () => {
  const a = skiPoints(), b = skiPoints({ t0: utc(2026, 0, 13, 9) });
  const { days, reason } = daysFromGpx(gpx([...b, ...a], 'snowboard'));   // out of order in the file
  assert.equal(reason, null);
  assert.deepEqual(days.map(d => [d.date, d.points.length]), [['2026-01-12', a.length], ['2026-01-13', b.length]]);
});

const joined = (a, b) => a.replace('</gpx>', '') + b.slice(b.indexOf('<trk>'));

test('each track of a GPX is judged by its own type', () => {
  const later = skiPoints({ t0: utc(2026, 0, 13, 9) });
  for (const text of [joined(gpx(hike, 'hiking'), gpx(later, 'alpine_ski')), joined(gpx(later, 'alpine_ski'), gpx(hike, 'hiking'))]) {
    const day = one(daysFromGpx(text));
    assert.deepEqual([day.date, day.points.length], ['2026-01-13', later.length]);
  }
  // skiing by its shape but named a ride: left out although another track is a ski day
  assert.equal(one(daysFromGpx(joined(gpx(skiPoints(), 'cycling'), gpx(later, 'snowboard')))).date, '2026-01-13');
  notSki(daysFromGpx(joined(gpx(hike, 'hiking'), gpx(skiPoints(), 'running'))));
});

test('the type of a link or an extension is not the type of the track', () => {
  const extra = '<link href="https://example.com/"><type>text/html</type></link><extensions><x:type>watch</x:type></extensions>';
  one(daysFromGpx(gpx(skiPoints(), 'alpine_ski').replace('<name>Day</name>', `<name>Day</name>${extra}`)));
  one(daysFromGpx(gpx(skiPoints()).replace('<name>Day</name>', `<name>Day</name>${extra}`)));
  notSki(daysFromGpx(gpx(skiPoints(), 'running').replace('<name>Day</name>', `<name>Day</name>${extra}`)));
});

test('a GPX cut off in the middle is read as far as it goes', () => {
  const text = gpx(skiPoints({ laps: 4 }), 'alpine_ski');
  assert.ok(one(daysFromGpx(text.slice(0, text.length * 0.7))).points.length > 300);
});

test('local dates follow the longitude', () => {
  assert.equal(localDate(utc(2026, 0, 11, 23, 30), 140.7), '2026-01-12');
  assert.equal(localDate(utc(2026, 0, 12, 2), -106.4), '2026-01-11');
  assert.equal(one(daysFromGpx(gpx(skiPoints({ lon: 140.7, lat: 42.8, t0: utc(2026, 0, 11, 23, 30) })))).date, '2026-01-12');
});

test('GPX as other writers put it: prefixes, single quotes, lon first, no zone on the time', () => {
  const text = gpx(skiPoints(), 'alpine_ski')
    .replace(/lat="([^"]+)" lon="([^"]+)"/g, "lon='$2' lat='$1'")
    .replace(/<(\/?)(trkpt|ele|time|type|trk|trkseg)\b/g, '<$1g:$2').replace(/\.000Z/g, '');
  const day = one(daysFromGpx(text));
  assert.deepEqual(day.points[3], skiPoints()[3]);
});

test('gaps in the data: a missing altitude takes the previous one and makes no lift', () => {
  const flat = Array.from({ length: 200 }, (_, k) => ({ lon: 7.7, lat: 46 + k * 1e-4, alt: 2000 - k, t: utc(2026, 0, 12, 9) + k * 5 }));
  const holes = flat.map((p, k) => (k % 10 < 3 ? { ...p, alt: undefined } : p));
  notSki(daysFromGpx(gpx(holes)));
  const day = one(daysFromGpx(gpx(skiPoints().map((p, k) => (k < 2 || k === 50 ? { ...p, alt: undefined } : p)))));
  assert.equal(day.points[50].alt, day.points[49].alt);
  assert.equal(day.points[0].alt, day.points[2].alt, 'the first points take the first known altitude');
  assert.equal(splitRunsLifts(day.points).lifts.length, 2);
});

test('gaps in the data: no times, no points and no GPX are unreadable, not a crash', () => {
  unreadable(daysFromGpx(gpx(skiPoints().map(({ t, ...p }) => p), 'alpine_ski')));
  unreadable(daysFromGpx(gpx([], 'alpine_ski')));
  unreadable(daysFromGpx('hello'));
  unreadable(daysFromGpx(''));
});

const records = pts => pts.map(p => ({ position_lat: p.lat, position_long: p.lon, enhanced_altitude: p.alt, timestamp: new Date(p.t * 1000).toISOString() }));

test('a FIT snowboard day sums its sessions', () => {
  const pts = skiPoints();
  const day = one(daysFromFit({ records: records(pts), sessions: [
    { sport: 'snowboarding', total_distance: 9000, total_descent: 700 },
    { sport: 'snowboarding', total_distance: 1000.5, total_descent: 100 },
    { sport: 'walking', total_distance: 500, total_descent: 5 },
  ] }));
  assert.deepEqual(day.totals, { distance: 10000.5, descent: 800 });
  assert.deepEqual(day.points, pts);
  assert.equal(day.date, '2026-01-12');
});

test('a FIT file of another sport is not a ski day; without a sport the track decides', () => {
  notSki(daysFromFit({ records: records(skiPoints()), sessions: [{ sport: 'running', total_distance: 5 }] }));
  assert.equal(one(daysFromFit({ records: records(skiPoints()), sessions: [{ total_distance: 5000, total_descent: 800 }] })).totals, null);
  one(daysFromFit({ records: records(skiPoints()) }));
  notSki(daysFromFit({ records: records(hike), sessions: [] }));
});

test('a FIT ski day without usable totals has none, so its runs are measured instead', () => {
  const day = one(daysFromFit({ records: records(skiPoints()), sessions: [{ sport: 'alpine_skiing', total_distance: 8000 }] }));
  assert.equal(day.totals, null);
});

test('a FIT file without positions is unreadable', () => {
  unreadable(daysFromFit({ records: [{ heart_rate: 90 }], sessions: [{ sport: 'alpine_skiing' }] }));
  unreadable(daysFromFit({}));
});

test('another sport without positions is not a ski day, rather than unreadable', () => {
  notSki(daysFromFit({ records: [{ heart_rate: 90 }], sessions: [{ sport: 'running', total_distance: 5000 }] }));
  notSki(daysFromGpx(gpx([], 'running')));
  notSki(daysFromGpx(gpx(skiPoints().map(({ t, ...p }) => p), 'cycling')));
  // a waypoint's type is not a sport
  unreadable(daysFromGpx(gpx([], 'alpine_ski').replace('<trk>', '<wpt lat="46" lon="7.7"><type>Summit</type></wpt><trk>')));
});

test('FIT points keep the last known altitude where one is missing', () => {
  const recs = records(skiPoints());
  delete recs[10].enhanced_altitude;
  assert.equal(pointsFromFit({ records: recs })[10].alt, pointsFromFit({ records: recs })[9].alt);
});

test('the Atlas totals still count alpine skiing only by default', () => {
  const s = [{ sport: 'snowboarding', total_distance: 1, total_descent: 1 }, { sport: 'alpine_skiing', total_distance: 2, total_descent: 3 }];
  assert.deepEqual(skiTotals(s), { distance: 2, descent: 3 });
});

test('the same day twice', () => {
  const day = pts => ({ points: pts });
  const morning = skiPoints();
  assert.equal(isDuplicate(day(morning), [day(morning)]), true);
  assert.equal(isDuplicate(day(morning.filter((_, k) => k % 3 === 0)), [day(morning)]), true);
  const afternoon = skiPoints({ t0: utc(2026, 0, 12, 13) });
  assert.equal(isDuplicate(day(afternoon), [day(morning)]), false);
  assert.equal(isDuplicate(day(morning), []), false);
});

// ---- a Garmin CSV --------------------------------------------------------------------------------------------
const near = (got, distance, descent) => {
  assert.ok(got, 'read');
  assert.ok(Math.abs(got.distance - distance) < 1 && Math.abs(got.descent - descent) < 1, JSON.stringify(got));
};

test('a Garmin ski CSV gives the distance and descent of its summary, whatever the language of its header', () => {
  near(totalsFromCsv(csv()), 7500, 1900);
  near(totalsFromCsv(`\ufeff${csv({ head: ['Runs', 'Time', 'Moving Time', 'Distance', 'Total Descent', 'Max Speed', 'Avg Speed'] })}`), 7500, 1900);
  near(totalsFromCsv(csv().replaceAll('"7:38.4"', '"a ""quoted"", name"').replaceAll('\r\n', '\n')), 7500, 1900);
  near(totalsFromCsv(csv({ runs: [['2.50', '480']], total: ['2.50', '480'] })), 2500, 480);
});

test('a decimal comma is read as one', () =>
  near(totalsFromCsv(csv({ runs: [['2,50', '480'], ['3,10', '1.020'], ['1,90', '400']], total: ['7,50', '1.900'] })), 7500, 1900));

test('miles and feet are recognised by how steep the numbers are', () =>
  near(totalsFromCsv(csv({ runs: [['1.55', '1,575'], ['1.93', '3,346'], ['1.18', '1,312']], total: ['4.66', '6,233'] })), 4.66 * 1609.344, 6233 * 0.3048));

test('a run without a number counts as nothing', () =>
  near(totalsFromCsv(csv({ runs: [['7.50', '1,900'], ['--', '--']] })), 7500, 1900));

test('any other CSV is refused', () => {
  const refused = text => assert.equal(totalsFromCsv(text), null, text.slice(0, 60));
  refused('');
  refused('name,age\nx,3\n');
  refused(csv({ runs: [] }));
  refused(csv({ total: ['9.50', '1,900'] }));                         // the runs do not add up to the summary
  refused(csv({ total: ['7.50', '2,900'] }));
  refused(csv({ total: ['--', '--'] }));
  refused(csv({ runs: [['1.00', '5:30'], ['1.00', '5:40']], total: ['2.00', '5:35'] }));   // a run on foot: laps with a pace
  refused(csv({ runs: [['30.00', '25.1']], total: ['30.00', '25.1'] }));                   // one lap on a bike: its speed
  refused(csv({ runs: [['1.00', '9,000']], total: ['1.00', '9,000'] }));                   // steeper than falling
});
