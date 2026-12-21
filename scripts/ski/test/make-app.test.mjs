// The poster tool's pure half (src/lib/atlas/browser/app.mjs): picks, panel plan, composed SVGs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  MAX_PICKS, LIMIT_NOTE, addPick, defaultTitle, toRoman, planPoster, panelLines, posterSvg, previewSvg, samePreviewLayout, sizeFor,
  shortName, devEndpoints, resortStatus, STATUS_TEXT, pngSizeFor, statusText, PISTES_FAILED, MAP_FAILED,
  resultsNote, NO_RESULTS, downloadNotes, focusTarget, LOADING_NOTE, FAILED_NOTE, workerClient, WORKER_TIMEOUT_MS, rotateTo,
  ridgeKey, summitOf, mountainsStatus, RIDGE_FAILED, ridgeWork, physicalSvg, layoutFor, ridgeScale, ridgeScales, SHARP_NOTE, downloadSpec, bandPrints, csvChoices, renamed,
} from '../../../src/lib/atlas/browser/app.mjs';
import { splitHeight } from '../../../src/lib/atlas/compose.mjs';
import { pageFor } from '../../../src/lib/atlas/paper.mjs';
import { VIEWS, boxZoom, seedFor, chooseSummit } from '../../../src/lib/atlas/ridge.mjs';
import { ridgeTiles } from '../../../src/lib/atlas/browser/ridgeJob.mjs';
import { tilesFor } from '../../../src/lib/atlas/terrain.mjs';
import { renderMap } from '../../../src/lib/atlas/render.mjs';
import { parsePistes, pisteLineSets } from '../../../src/lib/atlas/pistes.mjs';
import { terrainSvg } from '../../../src/lib/atlas/terrain.mjs';
import { prepareDay, compactDay } from '../../../src/lib/atlas/tracks.mjs';
import { skiPoints } from './ski-day.mjs';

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

test('Atlas titles follow the places and dates on the poster, regardless of day order', () => {
  const page = pageFor('A2', 'portrait', 'atlas'), phone = pageFor('phone', 'portrait', 'atlas');
  const saas = byId('fc37a3084e');
  const dates = [
    { date: '2026-01-05', resorts: [saas.id] }, { date: '2025-12-07', resorts: [VERBIER.id] },
    { date: '2023-01-05', resorts: [NISEKO.id] },
  ];
  assert.equal(defaultTitle([], page, dates), '');
  assert.equal(defaultTitle([saas], page), 'Saas Fee');
  assert.equal(defaultTitle([saas], phone, dates), 'Saas Fee · 2025/26');
  assert.equal(defaultTitle([saas, VERBIER], page, dates), 'Valais · 2025/26');
  assert.equal(defaultTitle([VERBIER, saas], phone, dates.toReversed()), 'Valais · 2025/26');
  assert.equal(defaultTitle([TROIS, saas], page), 'France & Switzerland');
  assert.equal(defaultTitle([saas, NISEKO], page, dates), 'Japan & Switzerland · 2023–2026');
  assert.equal(defaultTitle([{ ...saas, at: [168, -45] }], page, dates), 'Saas Fee · 2026');
});

test('Atlas keeps the place and season editable together, with a smaller date in the file too', () => {
  const args = { plan: planPoster([ZERMATT]), terrain: new Map(), pistes: new Map(), title: 'A & B · 2025/26' };
  for (const page of [pageFor('A4', 'portrait', 'atlas'), pageFor('phone', 'portrait', 'atlas')]) {
    const preview = previewSvg({ ...args, page });
    assert.match(preview, /data-text="title" data-value="A &amp; B · 2025\/26"/);
    for (const svg of [preview, posterSvg({ ...args, page, fonts })]) {
      const sizes = svg.match(/<text [^>]*font-size="([\d.]+)"[^>]*>A &amp; B<tspan font-size="([\d.]+)"[^>]*> · 2025\/26<\/tspan>/);
      assert.ok(sizes && +sizes[1] <= 60 && +sizes[2] < +sizes[1]);
    }
  }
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

test('the preview can show the maps alone, or one of them', () => {
  const plan = planPoster(ALPS), args = { plan, terrain: new Map(), pistes: new Map(), title: 'My title' };
  const one = previewSvg({ ...args, kind: 'maps', only: 1 });
  assert.ok(one.includes(plan.panels[1].name) && !one.includes(plan.panels[0].name));
  assert.doesNotMatch(previewSvg({ ...args, kind: 'maps' }), /My title/);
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
  const ridges = f => new Map(plan.panels.map((p, i) => [ridgeKey(p), st(f(i))]));
  assert.deepEqual(notes({ ...r, ridges: ridges(i => (i ? 'ok' : 'error')) }), [FAILED_NOTE], 'a failed print');
  for (const s of ['queued', 'loading']) assert.deepEqual(notes({ ...r, ridges: ridges(i => (i === 2 ? s : 'ok')) }), [LOADING_NOTE], `print ${s}`);
  assert.deepEqual(notes({ ...r, ridges: new Map() }), [LOADING_NOTE], 'a print not even queued');
  assert.deepEqual(notes({ ...r, ridges: ridges(i => (i ? 'loading' : 'error')) }), [LOADING_NOTE, FAILED_NOTE]);
  assert.deepEqual(notes({ ...r, ridges: ridges(() => 'ok') }), []);
  // a single map has no band: its prints do not matter
  assert.deepEqual(notes({ ...r, ridges: ridges(i => (i ? 'loading' : 'error')), only: 0 }), [], 'only ignores ridges');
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

// ---- the ridge band: one print per panel -------------------------------------------------------------------
const PRINT = {
  png: 'data:image/png;base64,UFJJTlQ=', paper: 'data:image/png;base64,UEFQRVI=', w: 1520, h: 760,
  name: 'Printhorn', alt: 3333, elevation: 3330, peakX: 0.4,
};

test('the poster draws the prints that have arrived, with their labels; a single map has none', () => {
  const plan = planPoster(ALPS);
  const ridges = new Map([[ridgeKey(plan.panels[1]), PRINT]]);
  const svg = posterSvg({ plan, terrain: new Map(), pistes: new Map(), ridges, title: 'x', fonts });
  assert.equal((svg.match(/<image [^>]*UFJJTlQ=/g) || []).length, 1, 'one print');
  assert.equal((svg.match(/<image [^>]*UEFQRVI=/g) || []).length, 1, 'its paper');
  assert.ok(svg.indexOf('UEFQRVI=') < svg.indexOf('UFJJTlQ='), 'paper under the ink');
  assert.match(svg, /Printhorn<tspan[^>]*>3/);
  const maps = posterSvg({ plan, terrain: new Map(), pistes: new Map(), ridges, title: 'x', fonts, kind: 'maps' });
  assert.equal((maps.match(/UFJJTlQ=/g) || []).length, 1, 'maps All has the band too');
  const one = posterSvg({ plan, terrain: new Map(), pistes: new Map(), ridges, title: 'x', fonts, kind: 'maps', only: 1 });
  assert.ok(!one.includes('UFJJTlQ='), 'a single map has no band');
  assert.equal(ridgeKey(plan.panels[0]), `ridge:${plan.panels[0].key}`);
});

test('a view is drawn at its own summit (as on the Atlas), a peak at its own, rule 3 needs the terrain', () => {
  const view = VIEWS['mattertal-saastal'];
  assert.deepEqual(summitOf({ source: 'view', view, name: null, alt: null }), { lat: view.lat, lon: view.lon });
  assert.deepEqual(summitOf({ source: 'peak', lat: 42.86, lon: 140.66, name: 'A', alt: 1 }), { lat: 42.86, lon: 140.66 });
  assert.equal(summitOf({ source: 'terrain' }), null);
});

test('the Mountains row: waiting, loading, drawn, or unavailable; no row without panels', () => {
  assert.equal(RIDGE_FAILED, 'Mountain view unavailable, try again');
  const plan = planPoster(ALPS);
  const of = (...s) => new Map(plan.panels.map((p, i) => [ridgeKey(p), { status: s[i] }]));
  assert.equal(mountainsStatus(planPoster([]), new Map()), null);
  assert.equal(mountainsStatus(plan, of('queued', 'queued', 'queued')), 'waiting');
  assert.equal(mountainsStatus(plan, new Map()), 'waiting', 'nothing queued yet');
  assert.equal(mountainsStatus(plan, of('ok', 'loading', 'queued')), 'loading');
  assert.equal(mountainsStatus(plan, of('ok', 'ok', 'queued')), 'waiting');
  assert.equal(mountainsStatus(plan, of('ok', 'ok', 'ok')), 'done');
  assert.equal(mountainsStatus(plan, of('ok', 'loading', 'error')), 'error');
  assert.equal(STATUS_TEXT[mountainsStatus(plan, of('ok', 'ok', 'ok'))], 'Drawn');
  // a print of a panel that is gone does not count
  const stale = of('ok', 'ok', 'ok'); stale.set('ridge:panel:1,2,3,4', { status: 'error' });
  assert.equal(mountainsStatus(plan, stale), 'done');
});

// The ridge pipeline with stubbed tiles and worker: run() calls wait until the test answers them.
const ALPHA = { id: 'ja', name: 'Alpha', box: [140.6, 42.8, 140.75, 42.9], at: [140.65, 42.85], country: 'Japan', top: 1200, km: { easy: 10 } };
const BETA = { id: 'jb', name: 'Beta', box: [140.7, 42.85, 140.8, 42.95], at: [140.75, 42.9], country: 'Japan', top: 1100, km: { easy: 5 } };
const parsed = (...peaks) => ({ pistes: [], lifts: [], peaks });
const tick = async (n = 5) => { for (let i = 0; i < n; i++) await new Promise(r => setImmediate(r)); };

// Object URLs, stubbed: created and revoked ones are recorded.
const blobs = { made: [], revoked: [] };
URL.createObjectURL = blob => { assert.ok(blob instanceof Blob); const u = `blob:test/${blobs.made.length}`; blobs.made.push({ u, blob }); return u; };
URL.revokeObjectURL = u => { blobs.revoked.push(u); };

function rig(picks) {
  const s = { plan: planPoster(picks), pistes: new Map() };
  const fetched = [], sent = [], log = { cancels: 0, changes: 0 };
  const work = ridgeWork({
    plan: () => s.plan, pistes: () => s.pistes,
    fetchTiles: async list => { fetched.push(list); return new Map(list.map(t => [`${t.z}/${t.x}/${t.y}`, new Uint8ClampedArray(4)])); },
    run: msg => new Promise((resolve, reject) => sent.push({ msg, resolve: v => resolve({ id: 0, ...v }), reject })),
    cancel: () => { log.cancels++; for (const j of sent) j.reject(new Error('stopped')); },   // settled ones ignore it
    onChange: () => { log.changes++; },
    warn: () => {},
  });
  const pistes = (id, status, data) => { s.pistes.set(id, { status, ...(data ? { data } : {}) }); work.pump(); };
  const job = picksOrPanel => work.jobs.get(ridgeKey(picksOrPanel));
  return { s, work, fetched, sent, log, pistes, job };
}

test('a print waits for every pick of its panel, then draws from their merged peaks', async () => {
  const r = rig([ALPHA, BETA]);
  const [panel] = r.s.plan.panels;
  r.work.sync();
  assert.equal(r.job(panel).status, 'queued');
  r.pistes(ALPHA.id, 'ok', parsed({ name: 'Low', alt: 900, lat: 42.82, lon: 140.62 }));
  r.pistes(BETA.id, 'loading');
  await tick();
  assert.equal(r.sent.length + r.fetched.length, 0, 'Beta is still loading');
  assert.equal(r.job(panel).status, 'queued');
  const high = { name: 'High', alt: 1300, lat: 42.9, lon: 140.75 };
  r.pistes(BETA.id, 'ok', parsed(high));
  await tick();
  assert.equal(r.job(panel).status, 'loading');
  assert.equal(r.sent.length, 1);
  const { msg } = r.sent[0];
  assert.equal(msg.kind, 'ridge');
  assert.deepEqual(msg.choice, chooseSummit({ box: panel.box, peaks: [{ name: 'Low', alt: 900, lat: 42.82, lon: 140.62 }, high] }));
  assert.equal(msg.choice.name, 'High', 'the merged peaks');
  assert.deepEqual(msg.summit, { lat: high.lat, lon: high.lon });
  assert.equal(msg.scale, 2);
  assert.equal(msg.seed, seedFor(panel.key));
  assert.deepEqual(r.fetched, [ridgeTiles(msg.summit, 6000)]);
  assert.ok(Array.isArray(msg.tiles) && msg.tiles.every(([k, b]) => typeof k === 'string' && b instanceof ArrayBuffer));
  r.sent[0].resolve(PRINT);
  await tick();
  assert.equal(r.job(panel).status, 'ok');
  assert.deepEqual(r.work.prints(), new Map([[ridgeKey(panel), { png: PRINT.png, paper: PRINT.paper, name: PRINT.name, alt: PRINT.alt, peakX: PRINT.peakX }]]));
});

test('a hand-set view is drawn at its own summit and width, without a summit job', async () => {
  const r = rig([ZERMATT]);
  const [panel] = r.s.plan.panels;
  r.work.sync();
  r.pistes(ZERMATT.id, 'ok', fixture);
  await tick();
  const view = VIEWS['mattertal-saastal'];
  assert.equal(r.sent.length, 1);
  assert.equal(r.sent[0].msg.kind, 'ridge');
  assert.equal(r.sent[0].msg.choice.source, 'view');
  assert.deepEqual(r.sent[0].msg.summit, { lat: view.lat, lon: view.lon });
  assert.deepEqual(r.fetched, [ridgeTiles(view, view.width)]);
});

test('failed pistes: rule 3 finds the summit in the box terrain first; no summit fails the print', async () => {
  const r = rig([NISEKO]);
  const [panel] = r.s.plan.panels;
  r.work.sync();
  r.pistes(NISEKO.id, 'error');
  await tick();
  const z = boxZoom(panel.box);
  assert.deepEqual(r.fetched, [tilesFor(panel.box, z)]);
  assert.equal(r.sent.length, 1);
  assert.deepEqual({ ...r.sent[0].msg, tiles: undefined }, { kind: 'summit', box: panel.box, z, tiles: undefined });
  const summit = { lat: 42.87, lon: 140.66 };
  r.sent[0].resolve({ summit });
  await tick();
  assert.equal(r.sent.length, 2);
  assert.equal(r.sent[1].msg.kind, 'ridge');
  assert.deepEqual(r.sent[1].msg.choice, { source: 'terrain' });
  assert.deepEqual(r.sent[1].msg.summit, summit);
  assert.deepEqual(r.fetched[1], ridgeTiles(summit, 6000));
  r.sent[1].reject(new Error('no terrain'));
  await tick();
  assert.equal(r.job(panel).status, 'error');
  assert.equal(mountainsStatus(r.s.plan, r.work.jobs), 'error');

  const none = rig([NISEKO]);
  none.work.sync();
  none.pistes(NISEKO.id, 'error');
  await tick();
  none.sent[0].resolve({ summit: null });
  await tick();
  assert.equal(none.job(none.s.plan.panels[0]).status, 'error', 'no terrain in the box');
  assert.equal(none.sent.length, 1, 'no ridge job without a summit');
});

test('a re-plan keeps the prints of unchanged panels; a merge draws the merged panel again', async () => {
  const r = rig([ZERMATT, NISEKO]);
  r.work.sync();
  r.pistes(ZERMATT.id, 'ok', fixture);
  r.pistes(NISEKO.id, 'ok', parsed({ name: 'Annupuri', alt: 1308, lat: 42.86, lon: 140.66 }));
  await tick();
  r.sent[0].resolve(PRINT);
  await tick();
  r.sent[1].resolve({ ...PRINT, png: 'data:image/png;base64,Tg==' });
  await tick();
  const [z, n] = r.s.plan.panels, zJob = r.job(z), nJob = r.job(n);
  assert.equal(zJob.status, 'ok');
  assert.equal(nJob.status, 'ok');
  // Verbier is a new panel; Zermatt and Niseko keep their keys and their prints
  r.s.plan = planPoster([ZERMATT, NISEKO, VERBIER]);
  r.work.sync();
  assert.equal(r.job(z), zJob);
  assert.equal(r.job(n), nJob);
  assert.equal(r.job(r.s.plan.panels[2]).status, 'queued');
  assert.equal(r.work.prints().size, 2);
  // Niseko's neighbour Alpha merges into one panel with a new key: drawn again, the old print dropped
  r.s.plan = planPoster([ZERMATT, NISEKO, ALPHA]);
  r.work.sync();
  const merged = r.s.plan.panels[1];
  assert.notEqual(merged.key, n.key);
  assert.equal(r.work.jobs.has(ridgeKey(n)), false);
  assert.equal(r.job(merged).status, 'queued');
  assert.equal(r.work.jobs.size, 2);
});

test('removing a pick aborts its print in flight and the queue moves on; a late answer is dropped', async () => {
  const r = rig([NISEKO, ZERMATT]);
  r.work.sync();
  r.pistes(NISEKO.id, 'ok', parsed({ name: 'Annupuri', alt: 1308, lat: 42.86, lon: 140.66 }));
  r.pistes(ZERMATT.id, 'ok', fixture);
  await tick();
  assert.equal(r.sent.length, 1, 'one print at a time');
  const niseko = r.s.plan.panels[0], first = r.sent[0];
  assert.equal(r.job(niseko).status, 'loading');
  r.s.plan = planPoster([ZERMATT]);
  r.work.sync();
  assert.equal(r.work.jobs.has(ridgeKey(niseko)), false, 'dropped at once');
  assert.equal(r.log.cancels, 1, 'the worker job is stopped');
  await tick();
  assert.equal(r.sent.length, 2, 'Zermatt is drawn next');
  assert.equal(r.sent[1].msg.choice.source, 'view');
  first.resolve(PRINT);   // too late: nobody waits for it
  r.sent[1].resolve(PRINT);
  await tick();
  assert.deepEqual([...r.work.jobs.keys()], [ridgeKey(r.s.plan.panels[0])]);
  assert.equal(r.job(r.s.plan.panels[0]).status, 'ok');
});

test('Retry on the Mountains row re-runs only the failed prints', async () => {
  const r = rig([ZERMATT, NISEKO]);
  r.work.sync();
  r.pistes(ZERMATT.id, 'ok', fixture);
  r.pistes(NISEKO.id, 'ok', parsed({ name: 'Annupuri', alt: 1308, lat: 42.86, lon: 140.66 }));
  await tick();
  r.sent[0].resolve(PRINT);
  await tick();
  r.sent[1].reject(new Error('no terrain'));
  await tick();
  const [z, n] = r.s.plan.panels, zJob = r.job(z);
  assert.equal(r.job(n).status, 'error');
  r.work.retry();
  await tick();
  assert.equal(r.job(z), zJob, 'the drawn print is kept');
  assert.equal(r.job(n).status, 'loading');
  assert.equal(r.sent.length, 3);
  assert.equal(r.sent[2].msg.choice.name, 'Annupuri');
});

test('retried pistes redraw a print only when the summit they choose changes', async () => {
  const annupuri = { name: 'Annupuri', alt: 1308, lat: 42.86, lon: 140.66 };
  // rule 3 because the pistes failed; they now succeed: drawn again from the peak
  const r = rig([NISEKO]);
  const [panel] = r.s.plan.panels;
  r.work.sync();
  r.pistes(NISEKO.id, 'error');
  await tick();
  r.sent[0].resolve({ summit: { lat: 42.87, lon: 140.66 } });
  await tick();
  r.sent[1].resolve(PRINT);
  await tick();
  assert.equal(r.job(panel).status, 'ok');
  r.pistes(NISEKO.id, 'queued');   // Retry
  await tick();
  assert.equal(r.job(panel).status, 'ok', 'nothing to redraw yet');
  r.pistes(NISEKO.id, 'error');    // failed again: keep the rule 3 print
  await tick();
  assert.equal(r.sent.length, 2);
  r.pistes(NISEKO.id, 'ok', parsed(annupuri));
  await tick();
  assert.equal(r.sent.length, 3);
  assert.equal(r.sent[2].msg.choice.source, 'peak');
  assert.equal(r.work.prints().get(ridgeKey(panel)).png, PRINT.png, 'the old print stays until the new one lands');
  r.sent[2].resolve({ ...PRINT, png: 'data:image/png;base64,TkVX' });
  await tick();
  assert.equal(r.work.prints().get(ridgeKey(panel)).png, 'data:image/png;base64,TkVX');

  // rule 3 with pistes that worked (no named peak): a later piste result changes nothing
  const t = rig([NISEKO]);
  t.work.sync();
  t.pistes(NISEKO.id, 'ok', parsed());
  await tick();
  t.sent[0].resolve({ summit: { lat: 42.87, lon: 140.66 } });
  await tick();
  t.sent[1].resolve(PRINT);
  await tick();
  t.pistes(NISEKO.id, 'ok', parsed(annupuri));
  await tick();
  assert.equal(t.sent.length, 2);
});

const label = p => [p.name, p.alt];

test('a hand-set view drawn while the pistes had failed gains its peak\'s name once they succeed, without a redraw', async () => {
  const matterhorn = { name: 'Matterhorn', alt: 4478, lat: 45.9763, lon: 7.6586 };
  const v = rig([ZERMATT]);
  const [panel] = v.s.plan.panels, key = ridgeKey(panel);
  v.work.sync();
  v.pistes(ZERMATT.id, 'error');
  await tick();
  assert.deepEqual(v.sent[0].msg.choice, { source: 'view', view: VIEWS['mattertal-saastal'], name: null, alt: null });
  v.sent[0].resolve({ ...PRINT, name: null, alt: 4470, elevation: 4470 });   // labelled with the terrain height
  await tick();
  assert.deepEqual(label(v.work.prints().get(key)), [null, 4470]);
  const job = v.job(panel), href = v.work.prints({ preview: true }).get(key), made = blobs.made.length, revoked = blobs.revoked.length;
  v.pistes(ZERMATT.id, 'queued');   // Retry
  await tick();
  const changes = v.log.changes;
  v.pistes(ZERMATT.id, 'ok', parsed(matterhorn));
  await tick();
  assert.equal(v.sent.length, 1, 'same view: no worker job');
  assert.equal(v.job(panel), job, 'not queued again');
  assert.equal(job.status, 'ok');
  assert.equal(job.fallback, false);
  assert.deepEqual(label(v.work.prints().get(key)), ['Matterhorn', 4478]);
  assert.deepEqual(v.work.prints().get(key).png, PRINT.png, 'the same print');
  assert.deepEqual(v.work.prints({ preview: true }).get(key).png, href.png);
  assert.deepEqual([blobs.made.length, blobs.revoked.length], [made, revoked], 'no object URL made or revoked');
  assert.ok(v.log.changes > changes, 'the poster is composed again with the name');
  // a peak without a mapped height labels the view with the terrain height
  const u = rig([ZERMATT]);
  u.work.sync();
  u.pistes(ZERMATT.id, 'error');
  await tick();
  u.sent[0].resolve({ ...PRINT, name: null, alt: 4470, elevation: 4470 });
  await tick();
  u.pistes(ZERMATT.id, 'ok', parsed({ ...matterhorn, alt: null }));
  await tick();
  assert.equal(u.sent.length, 1);
  assert.deepEqual(label(u.work.prints().get(ridgeKey(u.s.plan.panels[0]))), ['Matterhorn', 4470]);
});

test('a rule 3 print whose panel still has no named peak after the pistes recover is kept, not redrawn', async () => {
  const r = rig([NISEKO]);
  const [panel] = r.s.plan.panels, key = ridgeKey(panel);
  r.work.sync();
  r.pistes(NISEKO.id, 'error');
  await tick();
  r.sent[0].resolve({ summit: { lat: 42.87, lon: 140.66 } });
  await tick();
  r.sent[1].resolve({ ...PRINT, name: null, alt: 1300, elevation: 1300 });
  await tick();
  const job = r.job(panel), revoked = blobs.revoked.length;
  assert.equal(job.fallback, true);
  r.pistes(NISEKO.id, 'queued');   // Retry
  await tick();
  r.pistes(NISEKO.id, 'ok', parsed());   // no named peak in the box
  await tick();
  assert.equal(r.sent.length, 2, 'no summit or ridge job');
  assert.equal(r.job(panel), job, 'never queued again');
  assert.equal(job.status, 'ok');
  assert.equal(mountainsStatus(r.s.plan, r.work.jobs), 'done', 'the Mountains row stays Drawn');
  assert.equal(job.fallback, false);
  assert.deepEqual(label(r.work.prints().get(key)), [null, 1300]);
  assert.equal(blobs.revoked.length, revoked);
  // the pistes are settled for good: a later result changes nothing
  r.pistes(NISEKO.id, 'ok', parsed({ name: 'Annupuri', alt: 1308, lat: 42.86, lon: 140.66 }));
  await tick();
  assert.equal(r.sent.length, 2);
});

test('a print that failed while the pistes were down is drawn again once they recover, even at the same summit', async () => {
  const r = rig([NISEKO]);
  const [panel] = r.s.plan.panels, key = ridgeKey(panel);
  r.work.sync();
  r.pistes(NISEKO.id, 'error');   // offline: the pistes fail ...
  await tick();
  r.sent[0].reject(new Error('offline'));   // ... and so does rule 3's summit job
  await tick();
  assert.equal(r.job(panel).status, 'error');
  assert.equal(r.job(panel).fallback, true);
  r.pistes(NISEKO.id, 'queued');   // the resort row's Retry
  await tick();
  r.pistes(NISEKO.id, 'ok', parsed());   // back online, still no named peak: the same rule 3 summit
  await tick();
  assert.equal(r.sent.length, 2, 'the print is drawn again without a Mountains Retry');
  assert.equal(r.sent[1].msg.kind, 'summit');
  r.sent[1].resolve({ summit: { lat: 42.87, lon: 140.66 } });
  await tick();
  r.sent[2].resolve({ ...PRINT, name: null, alt: 1300, elevation: 1300 });
  await tick();
  assert.equal(r.job(panel).status, 'ok');
  assert.equal(r.job(panel).fallback, false);
  assert.equal(mountainsStatus(r.s.plan, r.work.jobs), 'done');
  assert.deepEqual(label(r.work.prints().get(key)), [null, 1300]);
});

test('the preview gets object URLs for the prints; downloads keep the data URLs', async () => {
  const r = rig([ZERMATT]);
  r.work.sync();
  r.pistes(ZERMATT.id, 'ok', fixture);
  await tick();
  const n = blobs.made.length;
  r.sent[0].resolve(PRINT);
  await tick();
  assert.equal(blobs.made.length, n + 2, 'two object URLs per print: ink and paper');
  const [ink, paper] = blobs.made.slice(n);
  for (const b of [ink, paper]) assert.equal(b.blob.type, 'image/png');
  assert.equal(Buffer.from(await ink.blob.arrayBuffer()).toString(), 'PRINT', 'the PNG bytes of the ink data URL');
  assert.equal(Buffer.from(await paper.blob.arrayBuffer()).toString(), 'PAPER', 'the PNG bytes of the paper data URL');
  const key = ridgeKey(r.s.plan.panels[0]);
  assert.deepEqual([r.work.prints({ preview: true }).get(key).png, r.work.prints({ preview: true }).get(key).paper], [ink.u, paper.u]);
  assert.deepEqual([r.work.prints().get(key).png, r.work.prints().get(key).paper], [PRINT.png, PRINT.paper]);
  const args = { plan: r.s.plan, terrain: new Map(), pistes: new Map(), title: 'x' };
  const preview = previewSvg({ ...args, ridges: r.work.prints({ preview: true }) });
  assert.ok(preview.includes(`href="${paper.u}"`) && preview.includes(`href="${ink.u}"`));
  assert.ok(preview.indexOf(`href="${paper.u}"`) < preview.indexOf(`href="${ink.u}"`), 'paper under the ink');
  assert.ok(!preview.includes('UFJJTlQ=') && !preview.includes('UEFQRVI='), 'no base64 in the preview');
  // a download (SVG, or the SVG rasterised for PNG) is composed from the data URLs
  const file = posterSvg({ ...args, fonts, ridges: r.work.prints() });
  assert.ok(file.includes(PRINT.png) && file.includes(PRINT.paper));
  assert.ok(!file.includes('blob:'));
});

test('a print\'s object URLs (ink and paper) are revoked when its panel goes or a redraw replaces it', async () => {
  // replaced: a rule 3 print redrawn after the pistes succeed
  const r = rig([NISEKO]);
  r.work.sync();
  r.pistes(NISEKO.id, 'error');
  await tick();
  r.sent[0].resolve({ summit: { lat: 42.87, lon: 140.66 } });
  await tick();
  r.sent[1].resolve(PRINT);
  await tick();
  const key = ridgeKey(r.s.plan.panels[0]), hrefs = () => { const p = r.work.prints({ preview: true }).get(key); return [p.png, p.paper]; };
  const old = hrefs();
  assert.ok(old.every(u => u.startsWith('blob:')) && old[0] !== old[1]);
  r.pistes(NISEKO.id, 'ok', parsed({ name: 'Annupuri', alt: 1308, lat: 42.86, lon: 140.66 }));
  await tick();
  for (const u of old) assert.ok(!blobs.revoked.includes(u), 'still shown while the redraw runs');
  r.sent[2].resolve({ ...PRINT, png: 'data:image/png;base64,TkVX', paper: 'data:image/png;base64,TlBBUA==' });
  await tick();
  const now = hrefs();
  for (const u of old) assert.ok(blobs.revoked.includes(u), `the replaced print's ${u} is revoked`);
  for (const u of now) assert.ok(!old.includes(u) && !blobs.revoked.includes(u));
  // removed: the panel's print is revoked with it
  r.s.plan = planPoster([]);
  r.work.sync();
  for (const u of now) assert.ok(blobs.revoked.includes(u), `${u} revoked with its panel`);
  assert.equal(r.work.jobs.size, 0);
  // a print that lands after its panel is gone gets no object URL at all
  const g = rig([ZERMATT]);
  g.work.sync();
  g.pistes(ZERMATT.id, 'ok', fixture);
  await tick();
  const n = blobs.made.length;
  g.s.plan = planPoster([]);
  g.work.sync();
  g.sent[0].resolve(PRINT);
  await tick();
  assert.equal(blobs.made.length, n);
});

// ---- paper -------------------------------------------------------------------------------------------------
const viewBoxOf = svg => svg.match(/^<svg[^>]*viewBox="([^"]+)"/)[1];
const posterOn = page => posterSvg({ plan: planPoster(ALPS), terrain: new Map(), pistes: new Map(), title: 'x', fonts, page });

test('A2 portrait is byte-identical to the poster without a page', () => {
  assert.equal(posterOn(pageFor('A2')), posterOn(undefined));
});

test('A1 through A4 share a preview but keep their own print dimensions', () => {
  const args = { plan: planPoster(ALPS), terrain: new Map(), pistes: new Map(), title: 'My season' };
  for (const design of ['atlas', 'stats']) for (const orientation of ['portrait', 'landscape']) {
    const a1 = pageFor('A1', orientation, design);
    const preview = previewSvg({ ...args, page: a1 });
    for (const id of ['A2', 'A3', 'A4']) {
      const page = pageFor(id, orientation, design);
      assert.ok(samePreviewLayout(a1, page));
      assert.equal(previewSvg({ ...args, page }), preview);
    }
  }
  const a1 = pageFor('A1'), a4 = pageFor('A4'), svg = posterOn(a1);
  assert.match(physicalSvg(svg, a1), /^<svg[^>]*width="594mm" height="841mm"/);
  assert.match(physicalSvg(svg, a4), /^<svg[^>]*width="210mm" height="297mm"/);
  assert.ok(pngSizeFor(svg, 36_000_000, a1).height > pngSizeFor(svg, 36_000_000, a4).height);
});

test('a different aspect ratio, orientation, style or phone layout needs a new preview', () => {
  const page = pageFor('A1');
  for (const other of [pageFor('30x40cm'), pageFor('A4', 'landscape'), pageFor('A4', 'portrait', 'atlas'), pageFor('phone')]) {
    assert.equal(samePreviewLayout(page, other), false);
  }
});

test('a landscape sheet gives a landscape poster', () => {
  assert.equal(viewBoxOf(posterOn(pageFor('A3', 'landscape'))), '0 0 1414.2 1000');
});

test('PNG pixels follow the paper at 300 dpi, within the pixel budget', () => {
  const a2 = posterOn(pageFor('A2')), a1 = posterOn(pageFor('A1'));
  assert.deepEqual(pngSizeFor(a2, 36_000_000, pageFor('A2')), { width: 4961, height: 7016, dpi: 300 });
  const desk = pngSizeFor(a1, 36_000_000, pageFor('A1'));
  assert.ok(desk.dpi >= 210 && desk.dpi <= 220, `A1 desktop ${desk.dpi} dpi`);
  const phone = pngSizeFor(a1, 16_000_000, pageFor('A1'));
  assert.ok(phone.width * phone.height <= 16_000_000, 'phone cap');
  assert.ok(phone.dpi < 150, `A1 phone ${phone.dpi} dpi`);
});

test('the SVG states its physical size and keeps its viewBox', () => {
  const page = pageFor('50x70cm', 'landscape');
  const svg = physicalSvg(posterOn(page), page);
  const root = svg.match(/^<svg[^>]*>/)[0];
  assert.ok(root.includes('width="700mm" height="500mm"'), root);
  assert.equal(viewBoxOf(svg), '0 0 1400 1000');
});

test('layoutFor flags nine maps on a landscape sheet as cramped, not on portrait', () => {
  const plan = { panels: Array.from({ length: 9 }, (_, i) => ({ key: `p${i}`, w: 500, h: 500 })), band: { count: 9 } };
  assert.equal(layoutFor(plan, { kind: 'poster', page: pageFor('A2', 'landscape') }).cramped, true);
  assert.equal(layoutFor(plan, { kind: 'poster', page: pageFor('A2') }).cramped, false);
});

test('ridge prints are engraved at 2 to 4 times, enough for 200 dpi or the file', () => {
  assert.equal(ridgeScale(546, pageFor('A2'), 300), 3);
  assert.equal(ridgeScale(546, pageFor('A1'), 215), 4);
  assert.equal(ridgeScale(130, pageFor('A4'), 300), 2);
  assert.equal(ridgeScale(546, pageFor('A1'), 100), 2);
});

test('ridgeScales gives each panel the scale of its band slot', () => {
  const plan = planPoster(ALPS), page = pageFor('A1');
  const layout = layoutFor(plan, { kind: 'poster', page });
  const scales = ridgeScales(plan, layout, page, 215);
  assert.deepEqual([...scales.keys()], plan.panels.map(ridgeKey));
  plan.panels.forEach((p, i) => assert.equal(scales.get(ridgeKey(p)), ridgeScale(layout.band.slots[i].w, page, 215)));
  const noBand = layoutFor(plan, { kind: 'maps', only: 0, page });
  assert.equal(ridgeScales(plan, noBand, page, 215).size, 0);
});

test('the phone screen: exact pixels, an SVG in pixels, screen-resolution prints, no PDF', () => {
  const p = pageFor('phone');
  assert.deepEqual(pngSizeFor('<svg viewBox="0 0 1000 1777.8">', 16_000_000, p), { width: 1080, height: 1920 });
  assert.match(physicalSvg('<svg viewBox="0 0 1000 1777.8" width="1000" height="1777.8">', p), /width="1080" height="1920"/);
  assert.equal(ridgeScale(900, p, 300), 2);
  const plan = planPoster(ALPS), spec = format => downloadSpec(() => ({ kind: 'poster', format, paper: 'phone', orientation: 'portrait' }), plan);
  assert.equal(spec('pdf').format, 'jpg');
  assert.equal(spec('svg').format, 'svg');
  assert.deepEqual(spec('jpg').page, p);
});

// ---- sharper prints for large paper --------------------------------------------------------------------------
const PEAK = { name: 'Peak', alt: 1250, lat: 42.85, lon: 140.66 };
const SHARP3 = { png: 'data:image/png;base64,MzM=', paper: 'data:image/png;base64,cDM=', name: 'Peak', alt: 1250, peakX: 0.5 };
const SHARP4 = { png: 'data:image/png;base64,NDQ=', paper: 'data:image/png;base64,cDQ=', name: 'Peak', alt: 1250, peakX: 0.5 };

async function drawn(picks = [ALPHA]) {
  const r = rig(picks);
  r.work.sync();
  for (const p of picks) r.pistes(p.id, 'ok', parsed(PEAK));
  await tick();
  r.sent.shift().resolve(PRINT);
  await tick();
  return { r, key: ridgeKey(r.s.plan.panels[0]) };
}

test('SHARP_NOTE copy', () => {
  assert.equal(SHARP_NOTE, 'Some mountains are at screen resolution.');
});

test('sharp draws a print again at the wanted scale, from the same summit and seed', async () => {
  const { r, key } = await drawn();
  const first = r.job(r.s.plan.panels[0]);
  const done = r.work.sharp(new Map([[key, 3]]));
  await tick();
  assert.equal(r.sent.length, 1);
  const { msg } = r.sent[0];
  assert.equal(msg.kind, 'ridge');
  assert.equal(msg.scale, 3);
  assert.deepEqual(msg.summit, { lat: PEAK.lat, lon: PEAK.lon });
  assert.equal(msg.seed, seedFor(r.s.plan.panels[0].key));
  assert.deepEqual(msg.choice, first.choice);
  r.sent.shift().resolve(SHARP3);
  const { prints, fellBack } = await done;
  assert.equal(fellBack, false);
  assert.equal(prints.get(key).png, SHARP3.png);
  assert.equal(prints.get(key).paper, SHARP3.paper);
  assert.equal(r.work.prints().get(key).png, PRINT.png, 'the preview keeps its scale-2 print');
});

test('sharp keeps prints by scale: 3, 4, then 3 again makes two worker calls', async () => {
  const { r, key } = await drawn();
  let calls = 0;
  const answer = async v => { await tick(); calls++; r.sent.shift().resolve(v); };
  const a = r.work.sharp(new Map([[key, 3]])); await answer(SHARP3); await a;
  const b = r.work.sharp(new Map([[key, 4]])); await answer(SHARP4); await b;
  const c = await r.work.sharp(new Map([[key, 3]]));
  assert.equal(calls, 2);
  assert.equal(r.sent.length, 0);
  assert.equal(c.prints.get(key).png, SHARP3.png);
});

test('scale 2 needs no worker call', async () => {
  const { r, key } = await drawn();
  const { prints } = await r.work.sharp(new Map([[key, 2]]));
  assert.equal(r.sent.length, 0);
  assert.equal(prints.get(key).png, PRINT.png);
});

test('a failed sharp draw keeps the scale-2 print and says so', async () => {
  const { r, key } = await drawn();
  const done = r.work.sharp(new Map([[key, 4]]));
  await tick();
  r.sent.shift().reject(new Error('worker out of memory'));
  const { prints, fellBack } = await done;
  assert.equal(fellBack, true);
  assert.equal(prints.get(key).png, PRINT.png);
});

test('a panel removed while its print is sharpened is aborted and left out', async () => {
  const { r, key } = await drawn();
  const done = r.work.sharp(new Map([[key, 4]]));
  await tick();
  assert.equal(r.sent.length, 1);
  r.s.plan = planPoster([BETA]);
  r.work.sync();
  const { prints } = await done;
  assert.ok(r.log.cancels >= 1, 'the worker job is cancelled');
  assert.equal(prints.has(key), false);
});

test('a print queued while sharp runs waits for the sharp draw to end', async () => {
  const far = { ...BETA, id: 'jf', box: [141.5, 43.5, 141.6, 43.6], at: [141.55, 43.55] };
  const r = rig([ALPHA, far]);
  r.work.sync();
  r.pistes(ALPHA.id, 'ok', parsed(PEAK));
  await tick();
  r.sent.shift().resolve(PRINT);
  await tick();
  const key = ridgeKey(r.s.plan.panels[0]);
  const done = r.work.sharp(new Map([[key, 3]]));
  await tick();
  assert.equal(r.sent.length, 1, 'the sharp draw is in the worker');
  r.pistes(far.id, 'ok', parsed({ name: 'Far', alt: 900, lat: 43.55, lon: 141.55 }));
  await tick();
  assert.equal(r.sent.length, 1, 'the far print waits');
  r.sent.shift().resolve(SHARP3);
  await done;
  await tick();
  assert.equal(r.sent.length, 1, 'now the far print runs');
  assert.equal(r.sent[0].msg.scale, 2);
});

test('downloadSpec reads the controls once and names the sheet and the map', () => {
  const plan = planPoster(ALPS);
  let reads = 0;
  const read = () => { reads++; return { kind: 'maps', format: 'jpg', paper: '50x70cm', orientation: 'landscape', panelKey: plan.panels[1].key }; };
  assert.deepEqual(downloadSpec(read, plan), { kind: 'maps', format: 'jpg', page: pageFor('50x70cm', 'landscape'), only: 1 });
  assert.equal(reads, 1);
  assert.equal(downloadSpec(() => ({ ...read(), format: 'png' }), plan).format, 'pdf', 'PNG is gone: the default instead');
  const poster = downloadSpec(() => ({ kind: 'poster', format: 'weird', paper: 'A2', orientation: 'portrait', panelKey: 'all' }), plan);
  assert.deepEqual(poster, { kind: 'poster', format: 'pdf', page: pageFor('A2'), only: undefined });
});

// ---- review fix: prints that change or land while sharpening ----------------------------------------------------
test('a print relabelled while it is sharpened keeps its sharp print, tagged with the ink it came from', async () => {
  const { r, key } = await drawn();
  const done = r.work.sharp(new Map([[key, 3]]));
  await tick();
  const job = r.job(r.s.plan.panels[0]);
  job.print = { ...job.print, name: 'Renamed' };   // as requeue() relabels: a new object, the same ink
  r.sent.shift().resolve(SHARP3);
  const { prints, fellBack } = await done;
  assert.equal(fellBack, false);
  assert.equal(prints.get(key).png, SHARP3.png);
  assert.equal(prints.get(key).from, PRINT.png);
});

test('bandPrints uses a sharp print only for the ink it was made from, and flags soft ones', () => {
  const cur = (png, name = 'N') => ({ png, paper: `${png}-paper`, name, alt: 1, peakX: 0.5 });
  const scales = new Map([['a', 3], ['b', 3], ['c', 3], ['d', 2]]);
  const prints = new Map([['a', cur('A', 'New name')], ['b', cur('B2')], ['c', cur('C')], ['d', cur('D')]]);
  const sharp = new Map([
    ['a', { png: 'A3', paper: 'A3p', peakX: 0.4, from: 'A' }],   // still the same ink: used, with the current label
    ['b', { png: 'B3', paper: 'B3p', peakX: 0.4, from: 'B1' }],  // redrawn meanwhile: not used
    ['d', cur('D')],
  ]);                                                             // c landed after sharpening: none
  const { ridges, soft } = bandPrints({ scales, sharp, prints });
  assert.deepEqual(ridges.get('a'), { png: 'A3', paper: 'A3p', name: 'New name', alt: 1, peakX: 0.4 });
  assert.equal(ridges.get('b').png, 'B2');
  assert.equal(ridges.get('c').png, 'C');
  assert.equal(ridges.get('d').png, 'D');
  assert.equal(soft, true);
  assert.equal(bandPrints({ scales: new Map([['a', 3]]), sharp, prints: new Map([['a', cur('A')]]) }).soft, false);
  assert.equal(bandPrints({ scales: new Map([['d', 2]]), sharp: new Map(), prints: new Map([['d', cur('D')]]) }).soft, false);
});

// ---- your own days -------------------------------------------------------------------------------------------
const dayAt = (entry, o = {}) => {
  const { id = 1, tail = [], ...rest } = o;
  return { ...prepareDay({ date: '2026-01-12', points: [...skiPoints({ lon: entry.at[0], lat: entry.at[1], ...rest }), ...tail], totals: null }), id, resorts: [entry.id] };
};
const dayArgs = () => {
  const plan = planPoster(ALPS);
  return { plan, terrain: new Map(plan.panels.map(p => [p.key, flat(p.w, p.h)])), pistes: new Map(ALPS.map(e => [e.id, fixture])), title: 'x', fonts };
};
// everything drawn for panel i (terrain, lines, marks, caption), up to the next panel
const partOf = (svg, i) => svg.slice(svg.indexOf(`poster-p${i}t-`), svg.indexOf(`poster-p${i + 1}t-`));

test('no days, no change; a day on one map leaves the others as they were', () => {
  const args = dayArgs(), before = posterSvg(args);
  assert.equal(posterSvg({ ...args, days: [] }), before);
  const after = posterSvg({ ...args, days: [dayAt(ZERMATT)] });
  assert.ok(partOf(before, 1).length > 500);
  assert.equal(partOf(after, 1), partOf(before, 1));
  assert.notEqual(partOf(after, 0), partOf(before, 0));
});

test('a map with a day: grey pistes under blue runs, and the numbers after the country', () => {
  const svg = posterSvg({ ...dayArgs(), days: [dayAt(ZERMATT)] }), part = partOf(svg, 0);
  assert.ok(part.includes('stroke="#C4C3BC"') && part.includes('stroke="#1237B0"'));
  assert.ok(!part.includes('stroke="#B43521"'), 'no piste colours');
  assert.match(part, /SWITZERLAND[^<]* · 1 DAY · [\d.]+ KM · /);
  assert.ok(svg.includes('>Intermediate<') && svg.includes('>Your runs<'), 'the mixed legend');
  const all = posterSvg({ ...dayArgs(), days: [dayAt(ZERMATT), dayAt(VERBIER, { id: 2 }), dayAt(COURCHEVEL, { id: 3 })] });
  assert.ok(all.includes('>Pistes<') && !all.includes('>Intermediate<'), 'every map has days');
});

test('points outside the frame are not in the lines', () => {
  const [panel] = planPoster([ZERMATT]).panels, { frame } = panel;
  const last = skiPoints({ lon: ZERMATT.at[0], lat: ZERMATT.at[1] }).at(-1);
  // driving north, one point every 5 s and about 150 m: out of the frame, then to 30 km past it
  const drive = [];
  for (let k = 1; last.lat + k * 0.00135 < frame.n + 0.27; k++) drive.push({ lon: last.lon, lat: last.lat + k * 0.00135, alt: 1600, t: last.t + k * 5 });
  const justOut = drive.filter(p => p.lat < frame.n + 0.01);   // about 1 km past it: the 300 m trimmed are outside too
  assert.ok(drive.length > justOut.length + 100);
  const far = panelLines(panel, [fixture], [dayAt(ZERMATT, { tail: drive })]);
  assert.equal(far, panelLines(panel, [fixture], [dayAt(ZERMATT, { tail: justOut })]));
  const runs = far.match(/<g class="runs">([\s\S]*?)<\/g>/)[1];
  const xy = [...runs.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map(m => [+m[1], +m[2]]);
  assert.ok(xy.length > 20 && xy.every(([x, y]) => x >= 0 && y >= 0 && x <= panel.w && y <= panel.h));
});

test('days kept compact give the same poster', () => {
  const totals = { distance: 12500, descent: 2200 };
  const days = [dayAt(ZERMATT, { laps: 4 }), { ...dayAt(ZERMATT, { id: 2, lon: ZERMATT.at[0] + 0.01 }), totals },
    { ...dayAt(VERBIER, { id: 3 }), resorts: [VERBIER.id, COURCHEVEL.id] }, { ...dayAt(VERBIER, { id: 4 }), totals, resorts: [VERBIER.id, COURCHEVEL.id] }];
  const svg = posterSvg({ ...dayArgs(), days });
  assert.ok((svg.match(/ KM · /g) ?? []).length >= 2);
  assert.equal(posterSvg({ ...dayArgs(), days: days.map(compactDay) }), svg);
});

test('the memo draws a map again when a day is added', () => {
  const args = { ...dayArgs(), memo: new Map() }, one = [dayAt(ZERMATT)];
  const first = posterSvg({ ...args, days: one });
  assert.equal(posterSvg({ ...args, days: one }), first);
  const two = posterSvg({ ...args, days: [...one, dayAt(ZERMATT, { id: 2, lon: ZERMATT.at[0] + 0.01 })] });
  assert.notEqual(partOf(two, 0), partOf(first, 0));
  assert.equal(two, posterSvg({ ...args, memo: undefined, days: [...one, dayAt(ZERMATT, { id: 2, lon: ZERMATT.at[0] + 0.01 })] }));
});

// ---- numbers without a track (a Garmin CSV) --------------------------------------------------------------------
const numbersOf = (entry, o = {}) => ({ id: '9@2026-01-12', date: '2026-01-12', resorts: [entry.id], totals: { distance: 7500, descent: 1900 }, ...o });

test('numbers without a track change the numbers line and nothing else', () => {
  const args = dayArgs(), before = posterSvg(args), after = posterSvg({ ...args, days: [numbersOf(ZERMATT)] });
  assert.match(partOf(after, 0), /SWITZERLAND[^<]* · 1 DAY · 7\.5 KM · 1\u2009900 M</);
  assert.ok(partOf(after, 0).includes('stroke="#B43521"'), 'the pistes keep their colours');
  assert.ok(!after.includes('>Your runs<') && after.includes('>Intermediate<'), 'the legend gains nothing');
  const plain = svg => svg.replace(/<text[^>]*>[^<]*SWITZERLAND[^<]*<\/text>/g, '');
  assert.equal(plain(after), plain(before));
});

test('numbers without a track add to those of the tracks on the map', () => {
  const track = { ...dayAt(ZERMATT), totals: { distance: 10_000, descent: 2000 } };
  const both = date => partOf(posterSvg({ ...dayArgs(), days: [track, numbersOf(ZERMATT, { date })] }), 0);
  assert.match(both('2026-01-13'), / · 2 DAYS · 17\.5 KM · 3\u2009900 M</);
  assert.match(both('2026-01-12'), / · 1 DAY · 17\.5 KM · 3\u2009900 M</);
  assert.equal(panelLines(planPoster([ZERMATT]).panels[0], [fixture], [track]).includes('class="runs"'), true);
  const all = posterSvg({ ...dayArgs(), days: [track, ...[VERBIER, COURCHEVEL].map(e => numbersOf(e))] });
  assert.ok(all.includes('>Your runs<') && all.includes('>Intermediate<'), 'maps with numbers alone still show piste colours');
});

test('the resort menu of a CSV offers the resorts on the poster and says what is missing', () => {
  const row = (o = {}) => ({ date: null, resortIds: [], ...o });
  assert.deepEqual(csvChoices(row(), []), { options: [], chosen: '', needs: 'needs its date and resort' });
  assert.deepEqual(csvChoices(row(), [ZERMATT, VERBIER]), { options: [ZERMATT.id, VERBIER.id], chosen: '', needs: 'needs its date and resort' });
  assert.deepEqual(csvChoices(row(), [ZERMATT]), { options: [ZERMATT.id], chosen: ZERMATT.id, needs: 'needs its date' }, 'the only one is chosen');
  assert.deepEqual(csvChoices(row({ date: '2026-01-12' }), [ZERMATT, VERBIER]), { options: [ZERMATT.id, VERBIER.id], chosen: '', needs: 'needs its resort' });
  const set = row({ date: '2026-01-12', resortIds: [VERBIER.id] });
  assert.deepEqual(csvChoices(set, [ZERMATT, VERBIER]), { options: [ZERMATT.id, VERBIER.id], chosen: VERBIER.id, needs: '' });
  assert.deepEqual(csvChoices(set, [ZERMATT]), { options: [ZERMATT.id, VERBIER.id], chosen: VERBIER.id, needs: '' }, 'kept when its chip is removed');
});

// ---- words written by the visitor --------------------------------------------------------------------------------
const nameKey = r => `name:${r.id}`;
test('renamed resorts: the names written, else their own; the picks themselves are not changed', () => {
  const texts = new Map([[nameKey(ZERMATT), '  Our first week '], [nameKey(VERBIER), '   ']]), out = renamed(ALPS, texts);
  assert.deepEqual(out.map(p => p.name), ['Our first week', VERBIER.name, TROIS.name, COURCHEVEL.name]);
  assert.equal(ZERMATT.name, byId(ZERMATT.id).name);
  assert.deepEqual(out.map(p => p.id), ALPS.map(p => p.id));
  assert.equal(defaultTitle(renamed([ZERMATT, NISEKO], texts)), `Our first week · ${NISEKO.name}`);
});

test('a new name is on the caption and the map label, also when the map is remembered; the maps stay the same', () => {
  const args = { ...dayArgs(), memo: new Map() }, before = posterSvg(args);
  const plan = planPoster(renamed(ALPS, new Map([[nameKey(ZERMATT), 'Hut <week>']])));
  const after = posterSvg({ ...args, plan });
  assert.equal((partOf(after, 0).match(/>Hut &lt;week&gt;</g) ?? []).length, 3, 'caption, dot label and its halo, escaped');
  assert.ok(!after.includes(ZERMATT.name));
  assert.equal(partOf(after, 1), partOf(before, 1));
  assert.deepEqual(plan.panels.map(p => p.key), args.plan.panels.map(p => p.key), 'nothing is loaded again');
  assert.deepEqual(plan.stats, args.plan.stats);
});

// a poster with every kind of text: prints for the summits, peaks on the maps, a day for the numbers and the legend
const wordsArgs = () => {
  const args = dayArgs(), f = args.plan.panels[0].frame;
  const peak = { name: 'Testhorn', alt: 3500, lon: f.w + 0.3 * (f.e - f.w), lat: f.s + 0.7 * (f.n - f.s) };
  args.pistes.set(ZERMATT.id, { ...fixture, peaks: [peak] });
  return {
    ...args, title: 'My title', days: [dayAt(ZERMATT)], memo: new Map(),
    ridges: new Map(args.plan.panels.map(p => [ridgeKey(p), { png: 'data:,i', paper: 'data:,p', name: 'Matterhorn', alt: 4478, peakX: 0.5 }])),
  };
};
const unescape = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
/** key → value of every text the preview lets the visitor change. */
const wordsOf = svg => new Map([...svg.matchAll(/ data-text="([^"]*)" data-value="([^"]*)"/g)].map(m => [unescape(m[1]), unescape(m[2])]));

test('every text but the data credit can be changed on the preview; a download has no trace of it', () => {
  const args = wordsArgs(), svg = previewSvg(args);
  const fixed = [...svg.matchAll(/<text([^>]*)>([\s\S]*?)<\/text>/g)].filter(([, a]) => !a.includes('data-text=') && !a.includes('stroke='));
  assert.equal(fixed.length, 1, fixed.map(m => m[2]).join(' | '));
  assert.match(fixed[0][2], /OpenStreetMap contributors \(ODbL\)/);
  const words = wordsOf(svg), p = args.plan.panels[0];
  assert.equal(words.get('title'), 'My title');
  assert.match(words.get('stats'), /^3 resorts · /);
  assert.equal(words.get(nameKey(ZERMATT)), ZERMATT.name);
  assert.equal(words.get(`name:${args.plan.panels[2].key}`), 'Les Trois Vallées · Courchevel', 'a shared map has a caption of its own');
  assert.match(words.get(`sub:${p.key}`), /1 DAY · /);
  assert.equal(words.get(`numeral:${p.key}`), 'I');
  assert.equal(words.get(`dot:${ZERMATT.id}`), 'Zermatt - Breuil-Cervinia');
  assert.equal(words.get(`summit:${p.key}`), 'Matterhorn 4\u2009478');
  assert.match(words.get(`scale:${p.key}`), /^\d+ k?m$/);
  assert.equal(words.get('legend:Your runs'), 'Your runs');
  assert.equal([...words].find(([k]) => k.startsWith('peak:'))?.[1], 'Testhorn 3500');
  assert.doesNotMatch(posterSvg(args), /data-(text|value)/);
});

test('each text written is drawn in place of the poster\'s own, escaped, in the preview and the download', () => {
  const args = wordsArgs(), keys = [...wordsOf(previewSvg(args)).keys()].filter(k => k !== 'title' && !/^name:(?!panel)/.test(k));
  const texts = new Map(keys.map((k, i) => [k, `W${i}<`]));
  const plan = planPoster(ALPS, texts), again = { ...args, plan, texts };
  const words = wordsOf(previewSvg(again)), file = posterSvg(again);
  for (const [k, v] of texts) {
    assert.equal(words.get(k), v, k);
    assert.ok(file.includes(`>${v.replace('<', '&lt;')}<`), k);
  }
  assert.equal(posterSvg({ ...args, texts: new Map(keys.map(k => [k, '  '])) }), posterSvg(args), 'emptied texts return');
});

test('one text changes alone: a map label leaves the caption, a numeral changes under the mountain and by the map', () => {
  const args = wordsArgs(), p = args.plan.panels[0], texts = new Map([[`dot:${ZERMATT.id}`, 'Hut'], [`numeral:${p.key}`, 'A']]);
  const plan = planPoster(ALPS, texts), words = wordsOf(previewSvg({ ...args, plan, texts }));
  assert.equal(words.get(nameKey(ZERMATT)), ZERMATT.name);
  assert.equal(words.get(`dot:${ZERMATT.id}`), 'Hut');
  assert.equal(plan.panels[0].numeral, 'A');
  assert.equal((posterSvg({ ...args, plan, texts }).match(/>A<\/text>/g) ?? []).length, 3, 'caption, band and its halo');
  const nameX = svg => +svg.match(/<text x="([\d.]+)"[^>]*data-text="name:/)[1];
  assert.ok(nameX(previewSvg({ ...args, plan, texts })) > nameX(previewSvg(args)) + 4, 'the name makes room for a letter wider than I');
});

test('a mountain\'s trailing digits stay its height; digits inside a name do not', () => {
  assert.deepEqual(splitHeight('Matterhorn 4478'), { name: 'Matterhorn', alt: '4478' });
  assert.deepEqual(splitHeight('Dent Blanche 4\u2009357 m'), { name: 'Dent Blanche', alt: '4\u2009357 m' });
  assert.deepEqual(splitHeight('K2 8611'), { name: 'K2', alt: '8611' });
  assert.deepEqual(splitHeight('K2'), { name: 'K2', alt: '' });
  assert.deepEqual(splitHeight('4478'), { name: '', alt: '4478' });
});

test('a label the visitor wrote is drawn even where it finds no free place, so it can be changed back', () => {
  const args = wordsArgs(), key = `dot:${ZERMATT.id}`, long = 'A very long label that has no room on this map at all, not even close to it';
  const words = wordsOf(previewSvg({ ...args, texts: new Map([[key, long]]) }));
  assert.equal(words.get(key), long);
});

test('texts in Chinese are measured one em wide, so they shrink to fit', () => {
  const args = wordsArgs(), size = title => +previewSvg({ ...args, title }).match(/<text[^>]*font-size="([\d.]+)"[^>]*data-text="title"/)[1];
  assert.equal(size('滑雪之旅'), 46);
  const n = 26, s = size('雪'.repeat(n));
  assert.ok(s < 46 && s * n <= 881, `${s}`);
});

test('a title that fits when shrunk is never cut, whatever its length', () => {
  const args = wordsArgs();
  for (let n = 39; n <= 73; n++) {
    const title = 'x'.repeat(n);
    assert.ok(previewSvg({ ...args, title }).includes(`>${title}<`), `${n} letters`);
  }
});
