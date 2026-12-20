import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { pisteQuery, parsePistes, pisteLineSets } from '../../../src/lib/atlas/pistes.mjs';
import { PISTE_COLOURS, PALETTE } from '../../../src/lib/atlas/style.mjs';

const fixture = JSON.parse(fs.readFileSync(new URL('./fixtures/overpass-small.json', import.meta.url), 'utf8'));

test('pisteQuery uses s,w,n,e order and asks for geometry', () => {
  const q = pisteQuery({ w: 7.7, e: 7.8, s: 46.0, n: 46.1 });
  assert.ok(q.includes('(46,7.7,46.1,7.8)'));
  assert.ok(q.startsWith('[out:json][timeout:25];'));
  assert.ok(q.includes('out geom;'));
  assert.ok(q.includes('"piste:type"="downhill"') && q.includes('pylon|station|goods') && q.includes('"natural"="peak"'));
});

test('parsePistes normalises difficulty, keeps one lift and the Latin peak', () => {
  const p = parsePistes(fixture);
  assert.deepEqual(p.pistes.map(x => x.difficulty), ['easy', 'intermediate', 'advanced', 'freeride', 'unknown']);
  assert.equal(p.lifts.length, 1);
  assert.deepEqual(p.lifts[0].points[0], { lon: 7.78, lat: 46.01 });
  assert.deepEqual(p.peaks, [{ name: 'Gornergrat', alt: 3089, lon: 7.75, lat: 46.09, prominence: null, wikidata: false }]);
});

test('pisteLineSets are in draw order with the spec colours', () => {
  const sets = pisteLineSets(parsePistes(fixture));
  assert.deepEqual(sets.map(s => s.name), ['piste-unknown', 'piste-easy', 'piste-intermediate', 'piste-advanced', 'lifts']);
  assert.deepEqual(sets.map(s => s.stroke), [PISTE_COLOURS.unknown, PISTE_COLOURS.easy, PISTE_COLOURS.intermediate, PISTE_COLOURS.advanced, PALETTE.lift]);
  assert.equal(sets[0].lines.length, 2); // freeride + unknown
  assert.ok(Number(sets[0].width) < Number(sets[1].width));
  assert.ok(sets.slice(0, 4).every(s => s.ink === true && s.minStep > 0));
  assert.equal(sets[4].dash, '.1 5');
  assert.equal(sets[4].lines.length, 1);
});

test('an empty Overpass answer parses to empty data and line sets', () => {
  for (const json of [{ elements: [] }, {}]) {
    const p = parsePistes(json);
    assert.deepEqual(p, { pistes: [], lifts: [], peaks: [] });
    const sets = pisteLineSets(p);
    assert.equal(sets.length, 5);
    assert.ok(sets.every(s => s.lines.length === 0));
  }
});

test('difficulty is matched case-insensitively and only as an own key; peaks carry prominence and wikidata', () => {
  const way = d => ({ type: 'way', tags: { 'piste:type': 'downhill', 'piste:difficulty': d },
    geometry: [{ lon: 7, lat: 46 }, { lon: 7.01, lat: 46.01 }] });
  const p = parsePistes({ elements: [way(' Expert '), way('constructor'), way('__proto__'), way('EASY'), way(undefined)] });
  assert.deepEqual(p.pistes.map(x => x.difficulty), ['advanced', 'unknown', 'unknown', 'easy', 'unknown']);
  const peak = (extra) => ({ type: 'node', lon: 7, lat: 46, tags: { natural: 'peak', name: 'Piz Test', ele: '3000', ...extra } });
  const q = parsePistes({ elements: [peak({ prominence: '412', wikidata: 'Q1' }), peak({ prominence: 'high' }), peak({})] });
  assert.deepEqual(q.peaks.map(x => [x.prominence, x.wikidata]), [[412, true], [null, false], [null, false]]);
});
