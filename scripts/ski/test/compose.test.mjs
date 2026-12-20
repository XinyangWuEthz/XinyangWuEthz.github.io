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
const overview = {
  mode: 'terrain', terrainSvg: terrain, w: W, h: H,
  dots: [{ x: 20, y: 20, numeral: 'I' }, { x: 50, y: 40, numeral: 'II' }, { x: 80, y: 60, numeral: 'III' }],
};
const stats = { resorts: 3, pisteKm: 1044, top: 3892 };
const fonts = { plex: 'UExFWA==', plexExt: 'RVhU', fondamento: 'Rk9ORA==' };
const title = 'Zermatt · Verbier · Méribel';
const LEGEND = ['Easy', 'Intermediate', 'Advanced', 'Freeride or ungraded', 'Lift'];

const poster = () => composePoster({
  layout: layoutPoster({ panels, overview }), title, stats, overview, panels, fonts,
});
const maps = (only) => composeMaps({ layout: layoutMaps({ panels, overview, only }), overview, panels, fonts });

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
  assert.ok(set.length >= 6, 'panel and overview numerals');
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

test('one map is drawn on its own page size; the poster and all maps on the poster page', () => {
  const root = svg => svg.match(/^<svg[^>]*>/)[0];
  const one = layoutMaps({ panels, overview, only: 1 });
  assert.notDeepEqual(one.page, { w: 1000, h: 1414.2 });
  const r = root(maps(1));
  assert.ok(r.includes(`viewBox="0 0 ${one.page.w} ${one.page.h}"`) && r.includes(`width="${one.page.w}" height="${one.page.h}"`), r);
  assert.ok(maps(1).includes(`<rect width="${one.page.w}" height="${one.page.h}" fill=`), 'paper covers the page');
  for (const svg of [poster(), maps()]) assert.ok(root(svg).includes('viewBox="0 0 1000 1414.2" width="1000" height="1414.2"'));
});

test('the poster parses and renders as SVG', async () => {
  const { width, height } = await sharp(Buffer.from(poster()), { density: 24 }).png().toBuffer({ resolveWithObject: true }).then(r => r.info);
  assert.ok(width > 300 && height / width > 1.4 && height / width < 1.43, `${width}×${height}`);
});

test('posterFonts reads the three embedded font files', () => {
  const f = posterFonts();
  for (const k of ['plex', 'plexExt', 'fondamento']) assert.ok(Buffer.from(f[k], 'base64').subarray(0, 4).toString() === 'wOF2', k);
});
