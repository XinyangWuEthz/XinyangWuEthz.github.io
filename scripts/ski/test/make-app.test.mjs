// The poster tool's pure half (src/lib/atlas/browser/app.mjs): picks, panel plan, composed SVGs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  MAX_PICKS, LIMIT_NOTE, addPick, defaultTitle, toRoman, planPoster, panelLines, posterSvg, previewSvg, sizeFor,
  shortName, devEndpoints, resortStatus, STATUS_TEXT, pngSizeFor, statusText, PISTES_FAILED, MAP_FAILED,
  resultsNote, NO_RESULTS, downloadNotes, focusTarget, LOADING_NOTE, FAILED_NOTE, workerClient, WORKER_TIMEOUT_MS, rotateTo,
} from '../../../src/lib/atlas/browser/app.mjs';
import { renderMap } from '../../../src/lib/atlas/render.mjs';
import { parsePistes, pisteLineSets } from '../../../src/lib/atlas/pistes.mjs';
import { terrainSvg } from '../../../src/lib/atlas/terrain.mjs';

const index = JSON.parse(fs.readFileSync('public/ski/make/resorts.json', 'utf8')).resorts;
const byId = id => index.find(r => r.id === id);
const ZERMATT = byId('fc76f378a2'), VERBIER = byId('fa9477e20c'), TROIS = byId('68b126bc31');
const COURCHEVEL = byId('23365b5cea'), NISEKO = byId('7467b4b92b');
const ALPS = [ZERMATT, VERBIER, TROIS, COURCHEVEL];
const fixture = parsePistes(JSON.parse(fs.readFileSync('scripts/ski/test/fixtures/overpass-small.json', 'utf8')));
const fonts = { plex: 'UExFWA==', plexExt: 'RVhU', fondamento: 'Rk9ORA==' };
const flat = (w, h) => terrainSvg({ w, h, contours: 'M1 1L9 9', shadeHref: 'data:image/png;base64,AAAA' });

test('picks: duplicates are ignored and a tenth pick is refused with a note', () => {
  let picks = [];
  for (const r of index.slice(0, MAX_PICKS)) picks = addPick(picks, r).picks;
  assert.equal(picks.length, 9);
  assert.equal(addPick(picks, picks[0]).picks, picks);
  const tenth = addPick(picks, index[MAX_PICKS]);
  assert.equal(tenth.picks.length, 9);
  assert.equal(tenth.note, LIMIT_NOTE);
  assert.equal(LIMIT_NOTE, 'Up to nine resorts');
  assert.equal(addPick([], ZERMATT).note, undefined);
});

test('the default title joins the picked names', () => {
  assert.equal(defaultTitle([ZERMATT, TROIS]), 'Zermatt - Breuil-Cervinia · Les Trois Vallées');
  assert.equal(defaultTitle([]), '');
});

test('roman numerals up to nine', () =>
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 9].map(toRoman), ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX']));

test('plan: overlapping picks share a numbered panel, one band print per panel', () => {
  const plan = planPoster(ALPS);
  assert.deepEqual(plan.panels.map(p => p.numeral), ['I', 'II', 'III']);
  assert.deepEqual(plan.panels.map(p => p.entries.length), [1, 1, 2]);
  assert.equal(plan.panels[2].name, 'Les Trois Vallées · Courchevel');
  assert.equal(plan.panels[2].country, 'France');
  for (const p of plan.panels) {
    assert.ok(p.w > 100 && p.h > 100 && p.zoom <= 12, p.key);
    assert.deepEqual(p.frame, { w: p.box.w, e: p.box.e, s: p.box.s, n: p.box.n });
  }
  assert.equal(new Set(plan.panels.map(p => p.key)).size, 3);
  assert.deepEqual(plan.band, { count: 3 });
  assert.equal(plan.overview, undefined, 'no overview any more');
  assert.equal(plan.stats.resorts, 3, 'Courchevel lies inside Les Trois Vallées and is not counted twice');
});

test('plan: a far pick is one more print; one pick has a band of one; no picks no band', () => {
  assert.deepEqual(planPoster([...ALPS, NISEKO]).band, { count: 4 });
  const one = planPoster([ZERMATT]);
  assert.deepEqual(one.band, { count: 1 });
  assert.equal(one.panels.length, 1);
  assert.equal(planPoster([]).panels.length, 0);
  assert.equal(planPoster([]).band, undefined);
});

test('panel sizes and piste lines match what renderMap (the worker) draws for the same frame', async () => {
  const [p] = planPoster([ZERMATT]).panels;
  const tile = new Uint8ClampedArray(256 * 256 * 4).fill(128);
  const r = await renderMap({
    frame: p.frame, mPerUnit: p.mPerUnit, refLat: p.refLat, zoom: p.zoom, getTile: () => tile, encodePng: () => 'data:,',
    terrain: { step: p.step, phoneStep: 200 }, lineSets: pisteLineSets(fixture), phone: false,
  });
  assert.deepEqual(sizeFor(p.frame, p.mPerUnit, p.refLat), { w: r.w, h: r.h });
  assert.deepEqual([p.w, p.h], [r.w, r.h]);
  assert.equal(panelLines(p, [fixture]), r.linesSvg);
});

test('the poster composes while data is missing: no terrain and no pistes yet', () => {
  const plan = planPoster(ALPS);
  const svg = posterSvg({ plan, terrain: new Map(), pistes: new Map(), title: defaultTitle(ALPS), fonts });
  assert.match(svg, /^<svg/);
  assert.doesNotMatch(svg, /undefined|NaN/);
  for (const n of ['Zermatt - Breuil-Cervinia', 'Les Trois Vallées · Courchevel']) assert.ok(svg.includes(n), n);
  assert.ok(svg.includes('3 resorts'));
});

test('a panel with terrain and pistes draws both; a failed neighbour does not stop it', () => {
  const plan = planPoster([ZERMATT, TROIS]);
  const [z, t] = plan.panels;
  const terrain = new Map([[z.key, flat(z.w, z.h)]]);
  const inFrame = { name: 'Testhorn', alt: 3500, lon: 7.72, lat: 45.96 };
  const pistes = new Map([[ZERMATT.id, { ...fixture, peaks: [...fixture.peaks, inFrame] }]]);   // Les Trois Vallées failed: no entry
  const svg = posterSvg({ plan, terrain, pistes, title: 'Two', fonts });
  assert.equal((svg.match(/M1 1L9 9/g) || []).length, 1, 'Zermatt terrain only');
  assert.match(svg, /stroke="#1237B0"/);
  assert.ok(svg.includes(t.name));
  // a peak inside the frame is labelled with its altitude; the fixture's Gornergrat lies north of the frame
  assert.match(svg, /Testhorn<tspan[^>]*>3500</);
  assert.ok(!svg.includes('Gornergrat'));
});

test('maps only: all panels or one', () => {
  const plan = planPoster(ALPS);
  const all = posterSvg({ plan, terrain: new Map(), pistes: new Map(), title: 'x', fonts, kind: 'maps' });
  assert.doesNotMatch(all, /km of pistes/);
  for (const p of plan.panels) assert.ok(all.includes(p.name), p.name);
  const one = posterSvg({ plan, terrain: new Map(), pistes: new Map(), title: 'x', fonts, kind: 'maps', only: 1 });
  assert.ok(one.includes(plan.panels[1].name));
  assert.ok(!one.includes(plan.panels[0].name));
});

test('the preview leaves the embedded fonts out (the page has them already)', () => {
  const plan = planPoster([ZERMATT]);
  const svg = previewSvg({ plan, terrain: new Map(), pistes: new Map(), title: 'Zermatt' });
  assert.doesNotMatch(svg, /@font-face|<style/);
  assert.ok(svg.includes('Zermatt'));
});

test('one panel made of overlapping picks gets one print slot, and no overview', () => {
  const plan = planPoster([TROIS, COURCHEVEL]);
  assert.equal(plan.panels.length, 1);
  assert.equal(plan.stats.resorts, 1);
  assert.deepEqual(plan.band, { count: 1 });
  const svg = posterSvg({ plan, terrain: new Map(), pistes: new Map(), title: 'x', fonts });
  assert.ok(!svg.includes('poster-ov'));
});

test('the poster draws a band numeral per panel, in panel order, before any print arrives', () => {
  const plan = planPoster(ALPS);
  const fondamento = svg => [...svg.matchAll(/<text ([^>]*font-family="Fondamento[^"]*"[^>]*)>([^<]*)<\/text>/g)]
    .filter(m => !m[1].includes('stroke=')).map(m => m[2]);
  const svg = posterSvg({ plan, terrain: new Map(), pistes: new Map(), title: 'x', fonts });
  // three caption numerals, then three band numerals (the band is drawn after the panels)
  assert.deepEqual(fondamento(svg).sort(), ['I', 'I', 'II', 'II', 'III', 'III']);
  assert.ok(!/<image [^>]*data:image\/png/.test(svg), 'no prints yet');
  const one = posterSvg({ plan, terrain: new Map(), pistes: new Map(), title: 'x', fonts, kind: 'maps', only: 1 });
  assert.deepEqual(fondamento(one), ['II'], 'a single map has no band');
});

test('map labels use a short resort name; captions keep the full one', () => {
  assert.equal(shortName(VERBIER.name), '4 Vallées – Verbier');
  assert.equal(shortName('Zermatt - Breuil-Cervinia'), 'Zermatt - Breuil-Cervinia');
  assert.equal(shortName('Les Trois Vallées'), 'Les Trois Vallées');
  assert.equal(shortName('Bergbahnen Hochkönig Maria Alm Dienten'), 'Bergbahnen Hochkönig…');
  assert.ok(shortName('Supercalifragilisticexpialidocious Resort').length <= 26);
  for (const r of index) assert.ok(shortName(r.name).length <= 26, r.name);
  const plan = planPoster([VERBIER]);
  const svg = posterSvg({ plan, terrain: new Map(), pistes: new Map(), title: 'x', fonts });
  assert.match(svg, />4 Vallées – Verbier</, 'the dot is labelled');
  assert.ok(svg.includes(VERBIER.name), 'the caption keeps the full name');
});

test('the Overpass endpoint override only works on a local host', () => {
  for (const host of ['localhost', '127.0.0.1', '[::1]']) assert.deepEqual(devEndpoints(host, '/no-such-path'), ['/no-such-path']);
  // the developer's own machine may point it anywhere, e.g. a public 503 service
  assert.deepEqual(devEndpoints('localhost', 'https://httpstat.us/503'), ['https://httpstat.us/503']);
  // ?endpoints=a,b sets the whole list; an array (e.g. [?endpoint=x]) is taken as it is
  assert.deepEqual(devEndpoints('localhost', '/a, https://b.example/api ,'), ['/a', 'https://b.example/api']);
  assert.deepEqual(devEndpoints('localhost', ['https://x.example/?a=1,2']), ['https://x.example/?a=1,2']);
  for (const v of [null, undefined, '', ' , ', [], [''], [null]]) assert.equal(devEndpoints('localhost', v), null);
  for (const v of ['/no-such-path', 'https://attacker.example/x', '/a,/b', ['/a']]) {
    assert.equal(devEndpoints('xinyangwuethz.github.io', v), null);
    assert.equal(devEndpoints('localhost.attacker.example', v), null);
  }
});

// A fake module Worker: records messages, answers only when the test says so.
function fakeWorkers() {
  const made = [];
  const create = () => {
    const w = {
      sent: [], terminated: false, onmessage: null, onerror: null,
      postMessage(msg) { if (this.terminated) throw new Error('posted to a terminated worker'); this.sent.push(msg); },
      terminate() { this.terminated = true; },
      reply(data) { this.onmessage?.({ data }); },
    };
    made.push(w);
    return w;
  };
  return { made, create };
}
const settle = p => p.then(v => ({ ok: true, v }), e => ({ ok: false, e }));
const sleep = ms => new Promise(r => setTimeout(r, ms));

test('terrain worker jobs fail after 90 s by default', () => assert.equal(WORKER_TIMEOUT_MS, 90_000));

test('a worker job with no answer times out; the worker is replaced and other jobs fail too', async () => {
  const { made, create } = fakeWorkers();
  const jobs = workerClient(create, { timeoutMs: 20 });
  const a = settle(jobs.run({ n: 1 })), b = settle(jobs.run({ n: 2 }));
  assert.equal(made.length, 1, 'one worker for both jobs');
  const [ra, rb] = await Promise.all([a, b]);
  assert.equal(ra.ok, false);
  assert.match(ra.e.message, /timed out/);
  assert.equal(rb.ok, false, 'the other pending job does not hang');
  assert.ok(made[0].terminated, 'the stuck worker is terminated');
  assert.equal(jobs.pending, 0);
  // the next job gets a fresh worker and its answer lands
  const c = jobs.run({ n: 3 });
  assert.equal(made.length, 2);
  made[1].reply({ id: made[1].sent[0].id, terrainSvg: '<svg/>' });
  assert.equal((await c).terrainSvg, '<svg/>');
  // a late answer from the terminated worker is ignored
  made[0].reply({ id: made[0].sent[0].id, terrainSvg: 'late' });
});

test('an answered worker job clears its timer; errors and crashes reject', async () => {
  const { made, create } = fakeWorkers();
  const jobs = workerClient(create, { timeoutMs: 20 });
  const a = jobs.run({ n: 1 });
  made[0].reply({ id: made[0].sent[0].id, w: 1 });
  assert.equal((await a).w, 1);
  await sleep(40);
  assert.equal(made[0].terminated, false, 'no timeout fired after the answer');
  const b = settle(jobs.run({ n: 2 }));
  made[0].reply({ id: made[0].sent[1].id, error: 'bad grid' });
  assert.equal((await b).e.message, 'bad grid');
  const c = settle(jobs.run({ n: 3 })), d = settle(jobs.run({ n: 4 }));
  let prevented = false;
  made[0].onerror({ message: 'boom', preventDefault: () => { prevented = true; } });
  assert.ok(prevented);
  const [rc, rd] = await Promise.all([c, d]);
  assert.equal(rc.e.message, 'boom');
  assert.equal(rd.e.message, 'boom');
  assert.ok(made[0].terminated);
  jobs.run({ n: 5 }).catch(() => {});
  assert.equal(made.length, 2, 'rebuilt lazily');
  jobs.terminate();
});

test('a queued resort waits; the one whose request is out is loading', () => {
  assert.equal(resortStatus({ status: 'queued' }, { status: 'ok' }), 'waiting');
  assert.equal(resortStatus({ status: 'queued' }, { status: 'loading' }), 'loading', 'one step in flight');
  assert.equal(resortStatus({ status: 'ok' }, { status: 'queued' }), 'waiting', 'terrain still queued');
  assert.equal(resortStatus({ status: 'loading' }, { status: 'queued' }), 'loading');
  assert.equal(resortStatus({ status: 'ok' }, { status: 'loading' }), 'loading');
  assert.equal(resortStatus({ status: 'ok' }, { status: 'ok' }), 'done');
  assert.equal(resortStatus({ status: 'error' }, { status: 'ok' }), 'error');
  assert.equal(resortStatus({ status: 'ok' }, { status: 'error' }), 'error');
  assert.deepEqual(STATUS_TEXT, { done: 'Drawn', loading: 'Loading…', waiting: 'Waiting…' });
});

test('the PNG has a long side of 7016 px on the composed page, capped by the pixel budget', () => {
  const plan = planPoster(ALPS);
  const svg = kind => posterSvg({ plan, terrain: new Map(), pistes: new Map(), title: 'x', fonts, kind });
  assert.deepEqual(pngSizeFor(svg('poster'), 36_000_000), { width: 4961, height: 7016 });
  assert.deepEqual(pngSizeFor(svg('maps'), 36_000_000), { width: 4961, height: 7016 });
  // a wide single map: a landscape PNG, 7016 px wide, in the page's proportions
  const wide = planPoster([{ ...ZERMATT, id: 'wide', box: [7.5, 45.9, 7.9, 46.05] }]);   // about 2 : 1
  const one = posterSvg({ plan: wide, terrain: new Map(), pistes: new Map(), title: 'x', fonts, kind: 'maps', only: 0 });
  const [, , pw, ph] = one.match(/viewBox="([^"]+)"/)[1].split(' ').map(Number);
  const { width, height } = pngSizeFor(one, 36_000_000);
  assert.equal(Math.max(width, height), 7016);
  assert.ok(Math.abs(width / height - pw / ph) < 0.001, `${width}×${height} vs page ${pw}×${ph}`);
  assert.equal(width > height, pw > ph);
  assert.ok(pngSizeFor(one, 16_000_000).width * pngSizeFor(one, 16_000_000).height <= 16_000_000, 'phone cap');
  const sq = pngSizeFor('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 450" width="900" height="450"></svg>', 36_000_000);
  assert.deepEqual(sq, { width: 7016, height: 3508 });
});

test('a failed terrain job says map data, a failed Overpass request says piste data', () => {
  assert.equal(PISTES_FAILED, 'Piste data unavailable, try again');
  assert.equal(MAP_FAILED, 'Map data unavailable, try again');
  assert.equal(statusText({ status: 'ok' }, { status: 'error' }), MAP_FAILED);
  assert.equal(statusText({ status: 'loading' }, { status: 'error' }), MAP_FAILED);
  assert.equal(statusText({ status: 'error' }, { status: 'ok' }), PISTES_FAILED);
  assert.equal(statusText({ status: 'error' }, { status: 'error' }), PISTES_FAILED);
  assert.equal(statusText({ status: 'ok' }, { status: 'ok' }), 'Drawn');
  assert.equal(statusText({ status: 'queued' }, { status: 'ok' }), 'Waiting…');
  assert.equal(statusText({ status: 'loading' }, undefined), 'Loading…');
});

test('a search with no match says so; an empty one says nothing', () => {
  assert.equal(NO_RESULTS, 'No resorts found');
  assert.equal(resultsNote('qqqxx', []), NO_RESULTS);
  assert.equal(resultsNote('zer', [ZERMATT]), '');
  assert.equal(resultsNote('', []), '');
  assert.equal(resultsNote('   ', []), '');
});

test('download notes say what the file is missing: still loading, failed, or both', () => {
  assert.equal(LOADING_NOTE, 'Some maps were still loading, so they are missing from this file.');
  assert.equal(FAILED_NOTE, 'Some maps could not be drawn, so they are missing from this file.');
  const plan = planPoster(ALPS);
  const st = s => ({ status: s });
  const all = s => ({
    pistes: new Map(ALPS.map(e => [e.id, st(s)])),
    terrain: new Map(plan.panels.map(p => [p.key, st(s)])),
  });
  const notes = a => downloadNotes({ plan, ...a });
  assert.deepEqual(notes(all('ok')), []);
  assert.deepEqual(notes(all('error')), [FAILED_NOTE]);
  for (const s of ['queued', 'loading']) {
    const p = all('ok'); p.pistes.set(COURCHEVEL.id, st(s));
    assert.deepEqual(notes(p), [LOADING_NOTE], `pistes ${s}`);
  }
  const pf = all('ok'); pf.terrain.set(plan.panels[0].key, st('error'));
  assert.deepEqual(notes(pf), [FAILED_NOTE], 'a failed panel');
  pf.terrain.set(plan.panels[1].key, st('loading'));
  assert.deepEqual(notes(pf), [LOADING_NOTE, FAILED_NOTE], 'loading first, then failed');
  const stale = all('ok'); stale.terrain.set('terrain:7,45,8,46', st('loading'));
  assert.deepEqual(notes(stale), [], 'terrain for no panel (the old overview key) is not waited for');
  const t = all('ok'); t.terrain.set(plan.panels[2].key, st('queued'));
  assert.deepEqual(notes({ ...t, only: 0 }), [], 'only panel I is in the file');
  assert.deepEqual(notes({ ...t, only: 2 }), [LOADING_NOTE]);
  const gone = all('ok'); gone.pistes.delete(ZERMATT.id);
  assert.deepEqual(notes(gone), [LOADING_NOTE], 'not even queued yet');
  const r = all('ok');
  assert.deepEqual(notes({ ...r, ridges: new Map(plan.panels.map((p, i) => [p.key, st(i ? 'ok' : 'error')])) }), [FAILED_NOTE], 'ridges are optional and counted when given');
});

test('a merged panel across two countries names both', () => {
  const a = { ...TROIS, country: 'Switzerland' }, b = { ...COURCHEVEL, country: 'Italy' };
  const plan = planPoster([a, b]);
  assert.equal(plan.panels.length, 1);
  assert.equal(plan.panels[0].country, 'Switzerland · Italy');
  const same = planPoster([TROIS, COURCHEVEL]);
  assert.equal(same.panels[0].country, 'France');
});

test('rotateTo starts the list at the endpoint that last answered', () => {
  const l = ['a', 'b', 'c', 'd'];
  assert.deepEqual(rotateTo(l, 'c'), ['c', 'd', 'a', 'b']);
  assert.deepEqual(rotateTo(l, 'a'), l);
  assert.deepEqual(rotateTo(l, 'zzz'), l);
  assert.deepEqual(rotateTo(l, null), l);
  assert.deepEqual(l, ['a', 'b', 'c', 'd']);
});

test('focus follows a status row through Retry, and is never taken from elsewhere', () => {
  const f = (buttonHadFocus, rowHasFocus, hasButtonNow) => focusTarget({ buttonHadFocus, rowHasFocus, hasButtonNow });
  assert.equal(f(true, false, false), 'row', 'the focused Retry is removed');
  assert.equal(f(false, true, true), 'button', 'the row has focus and Retry is back');
  assert.equal(f(true, false, true), null, 'the button stays: keeps its own focus');
  assert.equal(f(false, true, false), null, 'row keeps focus while loading');
  assert.equal(f(false, false, true), null, 'focus is elsewhere');
  assert.equal(f(false, false, false), null);
});
