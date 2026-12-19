import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { linesSvg, tracksSvg } from '../../../src/lib/atlas/lines.mjs';

test('tracksSvg returns exactly the string the Atlas has always drawn', () => {
  // fixture written from the old paths.mjs tracksSvg before it moved
  const want = fs.readFileSync(new URL('./fixtures/tracks-small.svg', import.meta.url), 'utf8');
  const got = tracksSvg({ w: 40, h: 30, runs: ['M10 10L20 20', 'M0 5L5 0L9 3'], lifts: ['M1 1L30 2'], runWidth: 2.2, runOpacity: 0.45 });
  assert.equal(got, want);
});

test('linesSvg draws layers in order and inks only the inked ones', () => {
  const svg = linesSvg({ w: 50, h: 20, layers: [
    { name: 'plain', paths: ['M0 0L1 1'], stroke: '#111111', width: 1, opacity: 0.5, dash: '2 3' },
    { name: 'inked', paths: ['M5 5L9 9'], stroke: '#222222', width: 2, opacity: 0.4, linejoin: 'round', ink: true },
  ] });
  assert.match(svg, /viewBox="0 0 50 20"/);
  assert.match(svg, /<filter id="ink"/);
  assert.equal(svg.match(/filter="url\(#ink\)"/g).length, 1);
  const inked = svg.slice(svg.indexOf('filter="url(#ink)"'));
  assert.ok(inked.includes('<path d="M5 5L9 9"/>'), 'inked layer sits inside the filter group');
  assert.ok(!inked.includes('<path d="M0 0L1 1"/>'), 'plain layer sits outside the filter group');
  assert.ok(svg.indexOf('class="plain"') < svg.indexOf('class="inked"'), 'layers keep their order');
  assert.match(svg, /\.plain path\{stroke:#111111;stroke-width:1px;stroke-dasharray:2 3;stroke-opacity:0\.5\}/);
  assert.match(svg, /\.inked path\{stroke:#222222;stroke-width:2px;stroke-opacity:0\.4;stroke-linejoin:round\}/);
});

test('linesSvg without inked layers declares no ink filter', () => {
  const svg = linesSvg({ w: 10, h: 10, layers: [{ name: 'a', paths: ['M0 0L1 1'], stroke: '#000', width: 1, opacity: 1 }] });
  assert.ok(!svg.includes('id="ink"'));
  assert.ok(svg.includes('<g class="a"><path d="M0 0L1 1"/></g>'));
});

test('consecutive inked layers share one ink filter group', () => {
  const layer = (name, ink) => ({ name, paths: [`M0 0L${name.length} 1`], stroke: '#000', width: 1, opacity: 1, ink });
  const svg = linesSvg({ w: 10, h: 10, layers: [layer('a', true), layer('bb', true), layer('ccc', false), layer('dddd', true)] });
  assert.equal(svg.match(/filter="url\(#ink\)"/g).length, 2);
  assert.ok(svg.includes('<g filter="url(#ink)"><g class="a">'));
  assert.ok(svg.includes('</g><g class="bb">'));
});
