import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { scopeIds, composePoster, composeMaps, statsLine, ATTRIBUTION } from '../../../src/lib/atlas/compose.mjs';
import { layoutPoster, layoutMaps } from '../../../src/lib/atlas/layout.mjs';
import { terrainSvg } from '../../../src/lib/atlas/terrain.mjs';
import { linesSvg, LIFT_LAYER } from '../../../src/lib/atlas/lines.mjs';
import { PISTE_COLOURS } from '../../../src/lib/atlas/style.mjs';
import { posterFonts } from '../fonts.mjs';

// Small synthetic panels: real terrainSvg / linesSvg output (so the `fade` mask, the `ink` filter and
// the bare `path{…}` rule are exactly what renderMap produces), 100 × 80 units.
const W = 100, H = 80;
const terrain = terrainSvg({ w: W, h: H, contours: 'M10 10L90 10L90 70', shadeHref: 'data:image/png;base64,AAAA', fade: { inset: 10, blur: 5 } });
const lines = linesSvg({ w: W, h: H, layers: [
  { name: 'piste-easy', paths: ['M10 20L80 60'], stroke: PISTE_COLOURS.easy, width: '1.8', opacity: '.9', ink: true },
  { name: 'piste-advanced', paths: ['M20 20L70 70'], stroke: PISTE_COLOURS.advanced, width: '1.8', opacity: '.9', ink: true },
  { ...LIFT_LAYER, paths: ['M30 70L60 10'] },
] });
const panel = (numeral, name, country, extra = {}) => ({
  numeral, name, country, terrainSvg: terrain, linesSvg: lines, w: W, h: H, mPerUnit: 28,
  marks: [
    { kind: 'resort', name: `${name} village`, x: 40, y: 40 },
    { kind: 'peak', name: `${name} Peak`, alt: 3104, x: 70, y: 25 },
  ],
  ...extra,
});
const panels = [panel('I', 'Zermatt', 'Switzerland'), panel('II', 'Verbier', 'Switzerland'), panel('III', 'Méribel', 'France')];
// One print per panel: the first drawn, the second still loading, the third failed (numerals only).
const PNG = 'data:image/png;base64,iVBORw0KGgo=', PAPER = 'data:image/png;base64,UEFQRVI=';
const band = [
  { numeral: 'I', png: PNG, paper: PAPER, w: 1600, h: 800, name: 'Matterhorn <Cervino> & Co', alt: 4478, peakX: 0.4 },
  { numeral: 'II' },
  { numeral: 'III' },
];
const stats = { resorts: 3, pisteKm: 1044, top: 3892 };
const fonts = { plex: 'UExFWA==', plexExt: 'RVhU', fondamento: 'Rk9ORA==' };
const title = 'Zermatt · Verbier · Méribel';
const LEGEND = ['Easy', 'Intermediate', 'Advanced', 'Freeride or ungraded', 'Lift'];

const poster = () => composePoster({
  layout: layoutPoster({ panels, band: { count: 3 } }), title, stats, band, panels, fonts,
});
const maps = (only) => composeMaps({ layout: layoutMaps({ panels, band: { count: 3 }, only }), band, panels, fonts });

const text = svg => svg.replace(/&amp;/g, '&');
const ids = svg => [...svg.matchAll(/\sid="([^"]*)"/g)].map(m => m[1]);
const styleBlocks = svg => [...svg.matchAll(/<style>([\s\S]*?)<\/style>/g)].map(m => m[1]);

test('scopeIds prefixes ids and every reference to them', () => {
  const out = scopeIds(terrain + lines, 'p3');
  assert.ok(out.includes('id="p3-fade"') && out.includes('id="p3-ink"') && out.includes('id="p3-feather"'));
  assert.ok(out.includes('url(#p3-fade)') && out.includes('url(#p3-ink)') && out.includes('url(#p3-feather)'));
  assert.ok(!/id="(fade|ink|feather)"/.test(out) && !/url\(#(fade|ink|feather)\)/.test(out));
  assert.equal(scopeIds('<use href="#fade"/><use xlink:href="#ink"/>', 'q'), '<use href="#q-fade"/><use xlink:href="#q-ink"/>');
  assert.ok(out.includes('href="data:image/png;base64,AAAA"'), 'data URLs are not references');
});

test('statsLine reads "N resorts · X km of pistes · highest point Y m", singular for one', () => {
  assert.equal(statsLine({ resorts: 3, pisteKm: 1044, top: 3892 }), '3 resorts · 1\u2009044 km of pistes · highest point 3\u2009892 m');
  assert.equal(statsLine({ resorts: 1, pisteKm: 12, top: 2210 }), '1 resort · 12 km of pistes · highest point 2\u2009210 m');
});

test('the poster is self-contained: no external URL, no /ski/ path, fonts embedded', () => {
  const svg = poster();
  assert.match(svg, /^<svg [^>]*viewBox="0 0 1000 1414.2"/);
  const noNamespaces = svg.replace(/\sxmlns(:\w+)?="[^"]*"/g, '');
  assert.ok(!/https?:/.test(noNamespaces), 'no http: or https: outside namespace declarations');
  assert.ok(!svg.includes('/ski/'));
  const faces = [...svg.matchAll(/@font-face\{([^}]*)\}/g)].map(m => m[1]);
  assert.equal(faces.length, 3);
  for (const [family, data] of [['IBM Plex Sans', fonts.plex], ['IBM Plex Sans', fonts.plexExt], ['Fondamento', fonts.fondamento]]) {
    assert.ok(faces.some(f => f.includes(`font-family:'${family}'`) && f.includes(`url(data:font/woff2;base64,${data})`)), family);
  }
  assert.ok(faces.every(f => /unicode-range:/.test(f) || f.includes('Fondamento')), 'the two Plex subsets declare their ranges');
});

test('every id in the poster is unique (two panels never share #fade or #ink)', () => {
  const all = ids(poster());
  assert.ok(all.length > 8);
  assert.deepEqual(all.filter((v, i) => all.indexOf(v) !== i), []);
  for (const svg of [maps(), maps(1)]) {
    const m = ids(svg);
    assert.deepEqual(m.filter((v, i) => m.indexOf(v) !== i), []);
  }
});

test('a nested map\'s styles cannot reach another map, the terrain or the page', () => {
  const svg = poster();
  // The only stylesheet left is the font declarations: no selector exists that could match anything.
  const css = styleBlocks(svg).join('').replace(/@font-face\{[^}]*\}/g, '');
  assert.equal(css, '');
  assert.ok(!svg.includes('vector-effect'), 'strokes scale with the poster');
  assert.ok(!/\sclass="/.test(svg), 'no class for the page stylesheet to hit when the poster is shown inline');
  // Each piste layer carries its own colour and the shared path defaults as attributes on its group.
  const easy = svg.match(/<g [^>]*stroke="#1237B0"[^>]*>/g) ?? [];
  assert.equal(easy.length, 3, 'one easy-piste group per panel');
  for (const g of easy) assert.ok(g.includes('fill="none"') && g.includes('stroke-linecap="round"'), g);
});

test('the poster names every resort, numeral, statistic, legend entry and the attribution', () => {
  const svg = text(poster());
  assert.ok(svg.includes(title));
  for (const p of panels) {
    assert.ok(svg.includes(`>${p.name}<`), p.name);
    assert.ok(svg.includes(`>${p.numeral}<`), p.numeral);
    assert.ok(svg.includes(`${p.name} village`), `${p.name} resort label`);
    assert.ok(svg.includes(`${p.name} Peak`), `${p.name} peak label`);
  }
  assert.ok(svg.includes('>3104</tspan>'), 'peak altitude, unformatted as on the Atlas');
  assert.ok(svg.includes(statsLine(stats)));
  for (const l of LEGEND) assert.ok(svg.includes(`>${l}<`), l);
  assert.ok(svg.includes(ATTRIBUTION));
  assert.ok(ATTRIBUTION.startsWith('© OpenStreetMap contributors (ODbL) · OpenSkiMap'));
  assert.ok(ATTRIBUTION.includes('AWS Terrain Tiles (Mapzen)'));
});

test('Fondamento sets roman numerals and nothing else', () => {
  const svg = poster();
  const set = [...svg.matchAll(/<text [^>]*font-family="Fondamento[^"]*"[^>]*>([^<]*)<\/text>/g)].map(m => m[1]);
  assert.ok(set.length >= 6, 'panel and band numerals');
  for (const s of set) assert.match(s, /^[IVXLC]+$/);
});

test('every map gets a scale bar of a round distance near a fifth of its width', () => {
  // 100 units × 28 m = 2.8 km wide → 20 % is 560 m → 500 m
  const svg = text(poster());
  assert.equal(svg.match(/fill="#454641">500 m</g)?.length, 3, 'one inked label per map (each also has a paper halo copy)');
});

test('maps only: no title, statistics or legend, still attributed', () => {
  for (const svg of [text(maps()), text(maps(2))]) {
    assert.ok(!svg.includes(title));
    assert.ok(!svg.includes('km of pistes'));
    assert.ok(!svg.includes('>Intermediate<'));
    assert.ok(svg.includes(ATTRIBUTION));
  }
  const one = text(maps(2));
  assert.ok(one.includes('>Méribel<') && !one.includes('>Zermatt<'));
});

test('one map is drawn on the page its layout gives; the poster and all maps on the poster page', () => {
  const root = svg => svg.match(/^<svg[^>]*>/)[0];
  const one = layoutMaps({ panels, band: { count: 3 }, only: 1 });
  assert.deepEqual(one.page, { w: 1000, h: 1414.2 });   // the default sheet; layout.test pins other sheets
  const r = root(maps(1));
  assert.ok(r.includes(`viewBox="0 0 ${one.page.w} ${one.page.h}"`) && r.includes(`width="${one.page.w}" height="${one.page.h}"`), r);
  assert.ok(maps(1).includes(`<rect width="${one.page.w}" height="${one.page.h}" fill=`), 'paper covers the page');
  for (const svg of [poster(), maps()]) assert.ok(root(svg).includes('viewBox="0 0 1000 1414.2" width="1000" height="1414.2"'));
});

test('the poster parses and renders as SVG', async () => {
  const { width, height } = await sharp(Buffer.from(poster()), { density: 24 }).png().toBuffer({ resolveWithObject: true }).then(r => r.info);
  assert.ok(width > 300 && height / width > 1.4 && height / width < 1.43, `${width}×${height}`);
});

// Fondamento texts (each band numeral also has a paper halo copy underneath).
const fondamento = svg => [...svg.matchAll(/<text ([^>]*font-family="Fondamento[^"]*"[^>]*)>([^<]*)<\/text>/g)]
  .filter(m => !m[1].includes('stroke=')).map(m => m[2]);

test('the band: paper then ink per drawn print, a numeral under every slot, missing prints keep the numeral', () => {
  const l = layoutPoster({ panels, band: { count: 3 } });
  const two = [band[0], band[1]];
  const svg = composePoster({ layout: layoutPoster({ panels: panels.slice(0, 2), band: { count: 2 } }), title, stats, band: two, panels: panels.slice(0, 2), fonts });
  // the panels' terrain carries its own (shade) images, base64 AAAA; the band's are the prints
  const images = (svg.match(/<image [^>]*>/g) ?? []).filter(i => !i.includes('AAAA'));
  assert.equal(images.length, 2, 'paper and ink for the drawn print, nothing for the missing one');
  assert.ok(images[0].includes(`xlink:href="${PAPER}"`), `paper first: ${images[0]}`);
  assert.ok(images[1].includes(`xlink:href="${PNG}"`), `ink on top: ${images[1]}`);
  // two caption numerals and two band numerals
  const set = fondamento(svg);
  assert.deepEqual(set.filter(s => s === 'I').length, 2);
  assert.deepEqual(set.filter(s => s === 'II').length, 2);
  // both images fill their slot; the numeral sits under the slot centre
  const s0 = layoutPoster({ panels: panels.slice(0, 2), band: { count: 2 } }).band.slots[0];
  for (const img of images) assert.ok(img.includes(`x="${s0.x}" y="${s0.y}" width="${s0.w}" height="${s0.h}"`), img);
  const num = [...svg.matchAll(/<text x="([\d.]+)" y="([\d.]+)" font-family="Fondamento[^"]*"[^>]*text-anchor="middle"[^>]*>I<\/text>/g)];
  assert.ok(num.some(m => Math.abs(+m[1] - (s0.x + s0.w / 2)) < 0.02 && +m[2] > s0.y + s0.h), 'numeral I under slot I');
  assert.equal(l.band.slots.length, 3);
});

test('the band lays each slot\'s paper over the slots before it: paper, ink, paper, ink in panel order', () => {
  const ink = n => `data:image/png;base64,SU5L${n}`, paper = n => `data:image/png;base64,UEFQ${n}`;
  const entries = [
    { numeral: 'I', png: ink(1), paper: paper(1), peakX: 0.5 },
    { numeral: 'II', paper: paper(2) },   // no ink: no paper either
    { numeral: 'III', png: ink(3), paper: paper(3), peakX: 0.5 },
  ];
  const svg = composePoster({ layout: layoutPoster({ panels, band: { count: 3 } }), title, stats, band: entries, panels, fonts });
  const hrefs = (svg.match(/<image [^>]*>/g) ?? []).filter(i => !i.includes('AAAA')).map(i => i.match(/xlink:href="([^"]*)"/)[1]);
  assert.deepEqual(hrefs, [paper(1), ink(1), paper(3), ink(3)]);
  assert.deepEqual(fondamento(svg).filter(s => s === 'II').length, 2, 'the slot without ink keeps its numeral');
});

test('the band label reads "Name 4 478" with a thin space, escaped, above the summit, in the peak-label style', () => {
  const svg = poster();
  assert.ok(svg.includes('Matterhorn &lt;Cervino&gt; &amp; Co'), 'names are escaped');
  assert.ok(!svg.includes('<Cervino>'));
  const label = svg.match(/<text [^>]*fill="#1B1D21">Matterhorn[^]*?<\/text>/)?.[0];
  assert.ok(label, 'inked label');
  assert.match(label, /<tspan dx="[\d.]+" font-size="[\d.]+" font-weight="400" fill="#6e6f6b">4\u2009478<\/tspan>/);
  assert.match(label, /font-weight="450"/);
  const slot = layoutPoster({ panels, band: { count: 3 } }).band.slots[0];
  const [, x, y] = label.match(/x="([\d.]+)" y="([\d.]+)"/);
  assert.ok(Math.abs(+x - (slot.x + 0.4 * slot.w)) < 0.02, `label x ${x}`);
  assert.ok(+y <= slot.y, 'label above the print');
});

test('band labels: height alone without a name, nothing without either, clamped inside the band', () => {
  const l = layoutPoster({ panels, band: { count: 3 } });
  const entries = [
    { numeral: 'I', png: PNG, alt: 2971, peakX: 0.5 },
    { numeral: 'II', png: PNG, peakX: 0.5 },
    { numeral: 'III', png: PNG, name: 'Aiguille de la Grande Sassière Ouest', alt: 3747, peakX: 1 },
  ];
  const svg = composePoster({ layout: l, title, stats, band: entries, panels, fonts });
  assert.match(svg, />2\u2009971<\/tspan><\/text>/, 'height alone');
  assert.ok(!/>2\u2009971<\/tspan>[^<]*Aiguille/.test(svg));
  const inked = [...svg.matchAll(/<text x="([\d.]+)" y="[\d.]+" font-size="([\d.]+)" font-weight="450" text-anchor="middle" fill="#1B1D21">([^<]*)<tspan[^>]*>([^<]*)<\/tspan>/g)];
  assert.equal(inked.length, 2, 'two band labels (the second print has neither name nor height)');
  const long = inked.find(m => m[3].startsWith('Aiguille') || m[3].includes('…'));
  const size = +long[2], w = long[3].length * size * 0.56 + 0.3 * size + long[4].length * 0.85 * size * 0.56;
  assert.ok(+long[1] + w / 2 <= l.band.x + l.band.w + 0.5, `label right edge ${+long[1] + w / 2} past the band`);
  assert.ok(+long[1] - w / 2 >= l.band.x - 0.5);
});

test('the poster without a band draws no band: same structure as before', () => {
  const svg = composePoster({ layout: layoutPoster({ panels }), title, stats, panels, fonts });
  assert.equal((svg.match(/<image /g) ?? []).length, (poster().match(/<image /g) ?? []).length - 2, 'only the band images (paper and ink) go');
  assert.deepEqual(fondamento(svg), ['I', 'II', 'III'], 'caption numerals only');
  for (const p of panels) assert.ok(svg.includes(`>${p.name}<`));
  assert.ok(!svg.includes('Matterhorn'));
});

test('posterFonts reads the three embedded font files', () => {
  const f = posterFonts();
  for (const k of ['plex', 'plexExt', 'fondamento']) assert.ok(Buffer.from(f[k], 'base64').subarray(0, 4).toString() === 'wOF2', k);
});

// ---- your own days -----------------------------------------------------------------------------------------
const NUMBERS = '4 DAYS · 86 KM · 14\u2009200 M';
const oneCell = (w, extra) => composePoster({
  layout: { ...layoutPoster({ panels: [panels[0]] }), cells: [{ index: 0, x: 60, y: 300, w, h: 200, map: { x: 60, y: 340, w, h: 160 } }] },
  title, stats, panels: [{ ...panels[0], ...extra }], fonts,
});
const captionOf = svg => svg.split('</svg>').at(-2)
  .match(/<text [^>]*letter-spacing="[^"]*"[^>]*fill="#6e6f6b">([^<]*)</)?.[1];

test('the numbers follow the country in the caption', () =>
  assert.equal(captionOf(oneCell(400, { numbers: NUMBERS })), `SWITZERLAND · ${NUMBERS}`));

test('in a narrow cell the country gives way, the numbers stay whole', () => {
  assert.equal(captionOf(oneCell(200, { country: 'United States of America', numbers: NUMBERS })), NUMBERS);
  const tiny = oneCell(130, { country: 'United States of America', numbers: NUMBERS });
  assert.equal(captionOf(tiny), NUMBERS);
  const [, x, size] = tiny.match(/<text x="([\d.]+)" y="[\d.]+" font-size="([\d.]+)" letter-spacing="[^"]*" fill="#6e6f6b">4 DAYS/);
  assert.ok(+x + NUMBERS.length * +size * 0.68 <= 60 + 130 + 0.5, 'inside the cell');
});

test('the legend names your runs and lifts: beside the piste colours, or with one grey for all pistes', () => {
  const layout = layoutPoster({ panels, band: { count: 3 } });
  const entries = legend => {
    const svg = composePoster({ layout, title, stats, band, panels, fonts, legend });
    return [...svg.matchAll(/<text x="([\d.]+)" y="[\d.]+" font-size="10.5" fill="#6e6f6b">([^<]*)</g)].map(m => ({ x: +m[1], label: m[2] }));
  };
  const labels = l => entries(l).map(e => e.label);
  assert.deepEqual(labels(undefined), LEGEND);
  assert.deepEqual(labels('mixed'), [...LEGEND, 'Your runs', 'Your lifts']);
  assert.deepEqual(labels('tracks'), ['Pistes', 'Lift', 'Your runs', 'Your lifts']);
  const last = entries('mixed').at(-1);
  assert.ok(last.x + last.label.length * 10.5 * 0.56 <= layout.legend.x + layout.legend.w, 'inside the legend box');
});
