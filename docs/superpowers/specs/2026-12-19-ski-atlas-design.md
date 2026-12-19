# Design: Ski Atlas (`/ski`)

**Date:** 2026-12-19
**Status:** Draft, awaiting user approval (builder check done; author answered map framing and regions)
**Approved mockup:** `.superpowers/brainstorm/8239-1797709339/content/ski-atlas-v3.html`
(local only, not committed). Generator: scratchpad `skimock/screen9.mjs`.

## Intent

A quiet side page on XinyangWuEthz.github.io that shows where the author has skied in the
Alps, drawn from their own Garmin GPS tracks on top of real terrain. It is a logbook (data,
not photos or memories). It should read as the work of someone with a long-term interest in
skiing who also cares about visual craft, and it must not look AI-generated or like a Strava
export.

Design language, as the author set it: Swiss International Style (grid, precise type),
vintage Alpine cartography (contour lines, printed texture), and a contemporary art book
(large white space, restrained text, asymmetric composition).

## Goals

- One page at `/ski/`, reached through a link in the site footer. Not in the main nav.
- Cumulative tracks per region on a contour map; runs skied more often read darker blue.
- Per-region figures (days, runs, descent, highest point, seasons) and a whole-Atlas index.
- Short personal sentences per region in the author's own words.
- Raw GPS data never leaves the author's machine.

## Non-goals (v1)

- Field Notes and Photographs sections (later, when there is material).
- Interactivity: no zoom, pan, hover, or per-day filtering. The maps are static SVG.
- A homepage entry. `/ski` is a side door; a small homepage teaser can come later.
- Per-day logs or dates on the page.

## Anti-goals

- Anything that looks like Strava or a fitness dashboard: 3D relief, heavy hillshade,
  gradients by speed, badges, charts for their own sake.
- Exposing exact dates, times, or a day-by-day trail of where the author was.
- Decorative red. Red is only the resort marker.

## Constraints

- Astro 5 + Tailwind 3 + MDX, static build on GitHub Pages (Node 20, `npm ci && npm run build`).
- The build must not fetch anything from the network. Terrain and tracks are precomputed and
  committed.
- `data-raw/` (FIT files) is listed in `.git/info/exclude` and is never committed.
- Self-hosted fonts only. IBM Plex Sans is already in `public/fonts/`.

## Approaches considered

1. **Precomputed static SVG per region (chosen).** An offline Node script turns FIT files
   plus terrain tiles into small committed data files; an Astro component renders them to
   inline SVG at build time. Zero client JS, fast, fully under design control.
2. **Client-side map library (MapLibre / Leaflet) with vector tiles.** Pannable, but brings
   a basemap look, a tile provider dependency, and JS weight; fighting its default styling
   would cost more than drawing our own.
3. **Pre-rendered raster images per region.** Simplest to embed, but text and lines blur on
   zoom and every tweak needs a re-render.

## Visual decisions (agreed in brainstorming)

Palette and intended share of the page:

| Name | Hex | Use |
|---|---|---|
| Book-paper white | `#FBFAF7` | page background (~85%) |
| Print black | `#1B1D21` | titles, body, peak triangles |
| Klein blue | `#1237B0` | ski runs, tiny accents (~3%) |
| Vermilion | `#B43521` | resort dots only (~1%) |
| Pencil grey | `#D0D0CA` | contours, rules |
| (support) | `#6E6F6B`, `#9A9A95` | secondary text, altitudes, lift dots |

- **Paper:** a fine grain overlay (SVG `feTurbulence`, multiply, very low alpha) over the
  whole page. No warm tint.
- **Terrain:** contours every 50 m, all one weight (no bold index lines), 0.7 px pencil
  grey. Hillshade at ~6% opacity. Terrain edges fade out with a feathered mask; no frame.
- **Runs:** Klein blue, stroke-opacity ~0.3 so overlaps accumulate; slight ink texture
  (displacement + tiny blur filter). Real, unsmoothed shapes.
- **Lifts:** dotted grey line.
- **Resorts:** vermilion dot, radius 6.6 in a 960-unit map (about 30% smaller than earlier
  drafts). Name next to it.
- **Peaks:** small black triangle, name in IBM Plex Sans, altitude in a smaller, lighter
  grey. No label background, no halo.
- **Roman region numerals** (I, II, …) in Fondamento (OFL), the only non-Plex font.

Page layout, 12-column grid, max 1440 px, generous vertical space:

1. Site header (existing).
2. Title block, left half: "Ski Atlas" + a two-line lede. Right: three totals (days,
   regions, descent).
3. One section per region:
   - numeral (col 1), region name very large in Plex Sans (cols 2–8, ~84 px), resort list;
   - left rail (cols 1–2): personal sentence (EN, optional ZH line), figures (days, runs,
     descent, highest, seasons), key (run ramp, lift, resort) and a scale bar;
   - map (cols 3–12).
4. Index: a real `<table>` of all regions (numeral, region, resorts, days, descent,
   highest) with a total row.
5. Colophon: data source and the privacy note.
6. Site footer (existing) with a new "Ski Atlas" link.

Mobile (< 768 px): single column; title, map full width, then figures in a two-column
grid, then key. Label sizes stay legible (labels scale with the SVG, so the map's label
font size is set in map units and checked at 375 px).

## Regions and map framing (decided by the author, 2026-12-19)

**Regions.** Nine, grouped by valley / ski domain. Verbier is its own region (it is in
Valais, not Vaud).

| Region | Resorts |
|---|---|
| Mattertal & Saastal | Zermatt, Saas-Fee, Breuil-Cervinia |
| Innsbruck | Patscherkofel, Glungezer, Axamer Lizum, Stubai Glacier |
| Les 3 Vallées | Les 3 Vallées |
| Val d’Anniviers | Grimentz, Zinal, Sierre-Anniviers |
| Oberwallis | Leukerbad, Lauchernalp, Belalp |
| Gstaad · Villars · Glacier 3000 | Gstaad, Villars-Gryon, Glacier 3000 |
| Verbier | Verbier · 4 Vallées |
| Haslital | Meiringen-Hasliberg |
| Prättigau | Fideriser Heuberge |

Numerals I–IX follow days skied, most first; ties by descent. (Builder's call on order; the
names and grouping are the author's.)

**One common scale for every map.** All maps use the scale of the approved Region I map:
about 28 m of ground per map unit, so 960 units ≈ 27 km (measured from the mockup's
bbox, 7.615–7.965 °E at 46 °N). The map column's width stands for the widest panel of
any region, so every panel renders at the same on-screen scale. Blue density and track
spread are therefore comparable across regions, and a small resort looks small.

**Panels per ski area.** A region with several separate ski areas shows one panel per
area, side by side in the map column (wrapping to a new row when needed):

- A panel's frame is its tracks' extent plus a 2 km terrain margin, at least 8 × 8 km.
- Resorts whose padded frames overlap merge into one panel (e.g. Patscherkofel and
  Glungezer likely share one).
- Panels keep the common scale, so their on-screen size is proportional to ground size.
  The largest frame, Region I, fills the map column (cols 3–12); others are smaller and
  sit top-left aligned, leaving white space (intended, art-book style).
- Each panel gets its own terrain (contours + hillshade) and feathered edge. One scale bar
  per region is enough because the scale is shared.
- If a region's panels are shorter than the left rail, the rail sets the section height;
  the panels stay at their natural size.

## Data pipeline

Offline, run by the author when new days are added. Lives in `scripts/ski/`; its
dependencies (`fit-file-parser`, `d3-contour`, `pngjs`) are devDependencies; the
projection is a small local equirectangular one, so no `d3-geo`.

1. **Input:** `data-raw/ski/garmin/fit/*.fit` (44 activities, 40 days, 2025/26 and
   2026/27 so far).
2. **Parse:** lat/lon/altitude per record, plus session total descent.
3. **Altitude:** the watch's barometer can be offset by hundreds of metres for a whole
   day (Les 3 Vallées read up to 3 830 m), so figures use terrain elevation sampled under
   the track, not the watch altitude. Runs and lifts use only altitude *changes*, which the
   offset does not affect.
4. **Split runs from lifts** by climb rate: rising faster than 0.6 m/s over a ±8-point
   window is lift.
5. **Assign regions** from a hand-kept config: resort → region, region name, personal
   label list (peaks with altitude, resort positions), highest lift station. Panels and
   their frames are computed from the tracks (see Regions and map framing).
6. **Terrain:** download AWS Terrain Tiles (terrarium, z12) for each panel frame once into
   `data-raw/ski/tiles/` (not committed); compute 50 m contours (d3-contour) and a
   hillshade image.
7. **Output (committed):**
   - `src/data/ski/regions.json`: per region, figures and panels; per panel, frame size,
     labels, and runs/lifts as SVG path strings, coordinates rounded to 0.1 map unit and simplified. No timestamps, no
     per-day grouping.
   - `public/ski/<panel>.terrain.svg`: contours, feathered mask and a half-resolution
     hillshade PNG embedded as a data URI, under 1.5 MB each. The page loads it as a lazy
     `<img>` under an inline SVG overlay of tracks and labels, which keeps the HTML small
     (under 600 KB).
8. **Figures:** days = distinct local dates; runs = descending segments; descent = sum of
   session descent; highest = max terrain elevation under the track; seasons = Nov–Apr spans.

## Site changes

- `src/pages/ski.astro` using `BaseLayout`, page background `#FBFAF7`.
- `src/components/ski/RegionMap.astro` (inline SVG from data), `RegionSection.astro`,
  `AtlasIndex.astro`.
- `public/fonts/fondamento-latin-400-normal.woff2` + `@font-face`.
- Footer: add "Ski Atlas" → `/ski/`.
- Personal sentences live in `src/data/ski/notes.ts` (one optional EN + ZH pair per region).

## Privacy

Showing which resorts the author has skied is intended. Not shown: dates, times, speeds,
per-day tracks. Tracks are merged per region and simplified. Raw FIT files and tiles stay
in `data-raw/`.

## Left to the builder

- Exact simplification tolerance and coordinate precision, as long as the map looks the
  same as the mockup at 1440 px.
- Component boundaries and file names beyond those listed.
- How the label positions are stored (map units vs lon/lat).

## Addendum, 2026-12-19: overview map, English only

At the author's request the page is English only (the Chinese note line is gone), and an overview map
now opens the page, above the regions:

- One frame around every ski day, padded ~0.6° east–west and ~0.35° north–south, at 500 m per unit
  (z8 terrain, 250 m contours, stronger hillshade so the Alpine arc reads at this scale).
- Every day's runs drawn as blue knots, every visited resort as a red dot (name on hover), region
  numerals in Fondamento linking to their sections, and a few grey towns for orientation (Zürich, Milano,
  Torino, Bolzano; others drop out when they would collide).
- Numerals are placed twice, at desktop and phone scale, so neither size has overlaps or drift.
- A Europe locator in the bottom-right corner: land from the z4 terrain (above sea level), with the
  overview's frame outlined in ink.
- A 50 km scale bar, then the region list (numeral + name) as links.

## Addendum, 2026-12-19: header and the western Swiss detail map

- Header: "Ski Atlas" set at 56 px (40 px on phones), totals on its baseline to the right, and the lede
  on one line beneath it from 1280 px up (it wraps below that). The lede names the watch (Garmin
  Forerunner 935, read from the FIT files' product id 2691).
- Between the overview and Region I, a closer map of the dense western Swiss cluster (regions I, IV, V,
  VI, VII, IX; Prättigau, Innsbruck and Les 3 Vallées stay out): 150 m per unit, z10 terrain, 100 m
  contours, every day's runs, resort dots linking to their region. Resort names show where they fit at
  the narrowest desktop width (all 14 today), otherwise on hover; on phones on tap. A caption lists the
  regions it covers, and the overview outlines its area with a thin box.

## Addendum, 2026-12-19: bigger desktop maps, sparse phone contours

- Desktop maps fill more of their frame: the feathered edge is narrower (region panels 40/22 units, was
  70/38; overview 36/22; detail 40/24) and the overview is padded 0.35° × 0.2° (was 0.6° × 0.35°).
- Phones draw maps at about a third of desktop size, where the desktop contour spacing reads as a grey
  smudge. Every map therefore has a phone terrain file (`*.terrain-m.svg`, picked by `<picture>` below
  768 px) with wider spacing and thinner lines: region panels 200 m (desktop 50 m), detail 600 m
  (100 m), overview 1500 m (250 m); lines 0.6 px at 75% opacity.
- Phones: overview and detail run edge to edge; the detail map comes before its region list and names
  the resorts that fit at phone size (12 of 14), the rest on tap; map labels use a lighter weight.
