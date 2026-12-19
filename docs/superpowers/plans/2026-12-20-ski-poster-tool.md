# Ski Poster Tool Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the Ski Atlas pipeline into a shared Node/browser library without changing the Atlas output, then add `/ski/make/`, where a visitor picks up to nine resorts and downloads an atlas poster of their pistes in the Atlas style.

**Architecture:** Pure drawing code moves to `src/lib/atlas/` (no `fs`, no `node:` imports, no personal config); `scripts/ski/` keeps the Node adapters (disk tile cache, OSM peak cache, FIT reading, my nine regions). One `renderMap` draws terrain and line layers for any frame; a new `compose` draws a complete self-contained SVG (marks, labels, numerals, scale bars, grain, text) for the poster. The tool page runs entirely in the browser: a committed resort index from OpenSkiMap, live Overpass queries for pistes and lifts, terrain tiles from AWS, computation in a Web Worker, SVG/PNG download.

**Tech Stack:** Astro 5, Tailwind 3, plain ESM (`.mjs`), `node:test`, existing deps `d3-contour`, `pngjs` (Node only), `sharp` (Node only, ridges). No new runtime dependencies.

**Spec:** `docs/superpowers/specs/2026-12-20-ski-poster-tool-design.md` (builds on `docs/superpowers/specs/2026-12-19-ski-atlas-design.md`)

## Global Constraints

- Work on a new branch `ski-poster` cut from `main` (main is at 13154e9 or later). Do not push or merge without asking.
- Static site on GitHub Pages: no server code, no secrets. Everything in the tool runs in the browser.
- `src/lib/atlas/**` imports nothing from `node:*`, `fs`, `pngjs`, `sharp`, `scripts/`, or `config.mjs`.
- Language stays JavaScript `.mjs`; tests stay `node:test` under `scripts/ski/test/`, run by `npm run test:ski`.
- Phase 0 (Tasks 1–4) must leave every file in `src/data/ski/atlas.json` and `public/ski/**` byte-identical (checked with the Task 1 snapshot).
- Palette: paper `#FBFAF7`, ink `#1B1D21`, Klein blue `#1237B0`, vermilion `#B43521`, pencil grey `#D0D0CA`, lift grey `#9A9A95`. Fonts: IBM Plex Sans for labels and text, Fondamento for roman numerals only.
- Piste colours: novice/easy `#1237B0`; intermediate `#B43521`; advanced/expert/extreme `#1B1D21`; freeride/unknown `#9A9A95`, thinner. European convention for every resort.
- Attribution on the page, on the poster, and on every maps-only image: "© OpenStreetMap contributors (ODbL) · OpenSkiMap" plus the terrain credit used in the `/ski/` colophon.
- Names drawn on the poster are Latin script only (index keeps the first Latin alternative of comma-separated names; peaks without a Latin name are not labelled).
- Maximum nine resorts per poster. Poster ratio 1:√2, portrait.
- PNG: poster long side ≈ 7016 px on desktop; on phones capped at 16 000 000 pixels.
- Query box per resort capped at 40 km a side around its centre; padded by 2 km.
- Overview: none for one resort; terrain when the picks' frame is ≤ 800 km in both directions; land outline (Europe-locator style) when larger.
- Overlapping picks merge into one panel; statistics drop an area that lies ≥ 80 % inside another picked area.
- Raw personal GPS data never enters the repository. OpenSkiMap downloads live under `data-raw/` (excluded from git).
- Overpass requests from the browser go one at a time to `https://overpass-api.de/api/interpreter`, with retry and back-off.

## Review Focus

1. **Overpass fails or rate-limits mid-poster** (HTTP 429/502/504, HTML error page): the panel keeps terrain, shows "Piste data unavailable, try again", the poster still downloads, and a retry fetches only the failed resort. Test in Task 7 (retry/back-off, non-JSON body) and Task 12 (browser check with a forced failure).
2. **Point-only resorts with odd or missing viewport hints**: a resort stored as a point with no `viewportHint` still gets a usable query box (point ± 5 km before padding). Test in Task 6.
3. **Downloaded SVG opened outside the browser** (Preview, Inkscape, Illustrator): no external references, fonts embedded, all element ids unique across nested maps (two panels must not share `#fade` or `#ink`). Test in Task 10.
4. **Phone limits**: PNG export under the 16 MP cap; a 40 km area does not request more than 64 terrain tiles per panel (zoom drops with scale). Tests in Task 8 (zoom rule) and Task 11 (`pngSize`).
5. **Search with accents and case**: "meribel" finds "Méribel", "niseko" finds "Niseko United", "trois vallees" finds "Les Trois Vallées" (digits are not translated into words). Test in Task 7.

---

### Task 1: Output snapshot and determinism check

**Files:**
- Create: `scripts/ski/snapshot.mjs`
- Test: `scripts/ski/test/snapshot.test.mjs`

**Interfaces:**
- Produces: `hashTree(roots: string[]) → Record<relPath, sha256hex>` (files under each root, recursively; a root may be a file); `diffSnapshots(a, b) → { changed: string[], missing: string[], extra: string[] }`; CLI `node scripts/ski/snapshot.mjs write <file>` and `check <file>` (roots fixed: `src/data/ski/atlas.json`, `public/ski`), `check` prints the diff and exits 1 on any difference.

- [ ] **Step 0: Branch** `git switch -c ski-poster` from an up-to-date `main`; set up the plan workspace (`<workspace>` below is the directory the executing skill's `sdd-workspace` prints).
- [ ] **Step 1: Write the failing test** `snapshot detects a changed, a missing and an extra file`: in a temp dir create `a.txt`, `d/b.txt`; snapshot; change one byte of `a.txt`, delete `d/b.txt`, add `d/c.txt`; assert `diffSnapshots` returns `{ changed: ['a.txt'], missing: ['d/b.txt'], extra: ['d/c.txt'] }`. Second test: identical trees give three empty arrays.
- [ ] **Step 2: Run** `node --test scripts/ski/test/snapshot.test.mjs`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement** `scripts/ski/snapshot.mjs` with `node:crypto` sha256; paths relative to each root's parent, forward slashes, sorted.
- [ ] **Step 4: Run the test.** Expected: PASS.
- [ ] **Step 5: Determinism check.** Run `npm run ski:build`, then `node scripts/ski/snapshot.mjs write <workspace>/run1.json`; run `npm run ski:build` again and `node scripts/ski/snapshot.mjs check <workspace>/run1.json`. `<workspace>` is the plan's git-ignored workspace directory. Expected: exit 0. If any file differs between two identical runs (most likely a `.webp` ridge), record `Ruling:` in the ledger and add an exclusion list to the CLI for exactly those files; the Phase 0 check then covers everything else.
- [ ] **Step 6: Baseline.** `git status` must show `src/data/ski/atlas.json` and `public/ski` unchanged after the rebuild (proves the committed output equals a fresh build). Save `<workspace>/baseline.json` with `write`.
- [ ] **Step 7: Commit** `git add scripts/ski/snapshot.mjs scripts/ski/test/snapshot.test.mjs && git commit -m "Add an output snapshot check for the ski pipeline"`.

### Task 2: Move the pure modules into `src/lib/atlas/`

**Files:**
- Create: `src/lib/atlas/style.mjs`, `project.mjs`, `paths.mjs`, `segments.mjs`, `panels.mjs`, `overview.mjs`, `labels.mjs`
- Delete: `scripts/ski/project.mjs`, `paths.mjs`, `segments.mjs`, `panels.mjs`, `overview.mjs`
- Modify: `scripts/ski/peaks.mjs` (keeps only `cacheCovers`, `fetchOsmPeaks`, `overpass`; label code moves to `labels.mjs`), `scripts/ski/config.mjs` (keeps regions, `DEFAULT_RESORT_KM`, `RESORT_SHARE`, `OVERVIEW_CITIES`, `LOCATOR`, `DETAIL`, personal values), `scripts/ski/build.mjs`, `scripts/ski/assign.mjs`, `scripts/ski/ridges.mjs`, `scripts/ski/terrain.mjs`, `src/components/ski/*` if they import moved code
- Test: `scripts/ski/test/lib-boundary.test.mjs`; existing tests updated to import from `../../../src/lib/atlas/…`

**Interfaces:**
- Produces: `style.mjs` exports every non-personal constant now in `config.mjs` under the same names (`M_PER_UNIT`, `CONTOUR_STEP`, `PANEL_MARGIN_M`, `MIN_PANEL_M`, `LIFT_CLIMB_MPS`, `LIFT_WINDOW`, `MIN_RUN_DROP_M`, `GAP_M`, `GAP_S`, `TRIM_M`, `OVERVIEW_M_PER_UNIT`, `OVERVIEW_CONTOUR_STEP`, `OVERVIEW_PAD`, `OVERVIEW_FADE`, `PANEL_FADE`, `PHONE_CONTOUR`, `PHONE_LINE`) plus `PALETTE` and `PISTE_COLOURS` (values from Global Constraints). `config.mjs` re-exports nothing from style; callers import each constant from where it lives.
- Every moved function keeps its name, parameters and defaults; defaults now come from `style.mjs`. `labels.mjs` exports `labelBox`, `labelSide`, `pickPeaks`, `placeLabels`. `panels.mjs` additionally exports `mergeOverlapping(boxes)` (the merge loop inside `framePanels`, returning merged boxes in the same order `framePanels` would before sorting) for Task 8.

- [ ] **Step 1: Write the failing test** `lib-boundary.test.mjs`: assert each of the seven files exists in `src/lib/atlas/`, and that no `.mjs` under `src/lib/atlas/` (recursive) contains an import matching `/from ['"](node:|fs['"]|path['"]|pngjs|sharp)|scripts\/ski|config\.mjs/`.
- [ ] **Step 2: Run** `node --test scripts/ski/test/lib-boundary.test.mjs`. Expected: FAIL, files missing.
- [ ] **Step 3: Move the code** (`git mv` where a file moves whole), split constants between `style.mjs` and `config.mjs`, update every import and the existing tests' import paths. Add `mergeOverlapping` by extracting, not rewriting.
- [ ] **Step 4: Run** `npm run test:ski`. Expected: all pass (count = previous count + 1 file).
- [ ] **Step 5: Run** `npm run ski:build && node scripts/ski/snapshot.mjs check <workspace>/baseline.json && npm run build`. Expected: snapshot exit 0, site builds.
- [ ] **Step 6: Commit** `git add -A src/lib scripts/ski src/components/ski && git commit -m "Move the pure ski map code into src/lib/atlas"`.

### Task 3: Terrain without the file system

**Files:**
- Create: `src/lib/atlas/terrain.mjs`, `scripts/ski/tiles.mjs`
- Delete: `scripts/ski/terrain.mjs`
- Modify: `scripts/ski/build.mjs`, `scripts/ski/ridges.mjs`, `scripts/ski/test/terrain.test.mjs`, `scripts/ski/test/lib-boundary.test.mjs` (add `terrain.mjs` to the expected files)

**Interfaces:**
- Produces (lib): `tilesFor(bbox, z) → {z, x, y}[]`; `elevationGrid(frame, getTile, z = 12, { mPerUnit, refLat })` where `getTile(tx, ty) → Uint8Array | Uint8ClampedArray | null` (RGBA, 256 × 256; `null` only allowed for `summitGrid`); `summitGrid({lat, lon}, radius, getTile, z = 12)`; `sampleGrid`, `contourPaths`, `landPath` unchanged; `hillshade(grid, exaggerate = 1.4) → { width, height, rgba: Uint8ClampedArray }` (the same half-resolution pixels `hillshadePng` writes today); `terrainSvg({ ..., shadeHref })` where `shadeHref` is a `data:` URL string (replaces `shadePng`).
- Produces (Node): `ensureTiles(bbox, dir, z)` (moved unchanged); `diskTiles(dir, z, { allowMissing = false }) → getTile`; `pngDataUrl({ width, height, rgba }) → string` via `pngjs`, byte-identical to today's `data:image/png;base64,…`.

- [ ] **Step 1: Write the failing tests** in `terrain.test.mjs`: (a) `elevationGrid reads elevation from an in-memory tile getter`: a getter returning one constant RGBA tile encoding 1000 m (terrarium: R=131, G=232, B=0) gives a grid whose every cell is within 0.5 m of 1000; (b) `hillshade returns raw pixels and pngDataUrl encodes them as before`: on the existing test frame, `pngDataUrl(hillshade(grid))` equals `'data:image/png;base64,' + <old hillshadePng output>.toString('base64')` — capture the old output into a fixture file `scripts/ski/test/fixtures/hillshade-6km.txt` **before** deleting the old module; (c) keep the existing contour/terrainSvg tests, switched to `shadeHref`.
- [ ] **Step 2: Run** `node --test scripts/ski/test/terrain.test.mjs`. Expected: FAIL (new exports missing).
- [ ] **Step 3: Implement** the lib module and the Node adapter; update `build.mjs`'s `writeTerrain` and `ridges.mjs` to pass `diskTiles(...)` and `pngDataUrl(hillshade(...))`.
- [ ] **Step 4: Run** `npm run test:ski`. Expected: all pass.
- [ ] **Step 5: Run** `npm run ski:build && node scripts/ski/snapshot.mjs check <workspace>/baseline.json`. Expected: exit 0.
- [ ] **Step 6: Commit** `git commit -m "Read terrain through a tile getter so it runs in the browser"`.

### Task 4: Generic line layers and `renderMap`

**Files:**
- Create: `src/lib/atlas/lines.mjs`, `src/lib/atlas/render.mjs`
- Modify: `src/lib/atlas/paths.mjs` (`tracksSvg` moves to `lines.mjs`, `toPathD` stays), `scripts/ski/build.mjs`
- Test: `scripts/ski/test/lines.test.mjs`, `scripts/ski/test/render.test.mjs`

**Interfaces:**
- Produces: `linesSvg({ w, h, layers })`, layer = `{ name, paths: string[], stroke, width, opacity, dash?, linejoin?, ink?: boolean }`, layers drawn in order, inked layers wrapped in the ink filter; `tracksSvg({ w, h, runs, lifts, runWidth, runOpacity })` returns exactly today's string, built on `linesSvg`.
- Produces: `async renderMap({ frame, mPerUnit, refLat, zoom, getTile, encodePng, terrain: { step, phoneStep, minStep = 3, exaggerate, shadeOpacity, fade }, lineSets = [] })` → `{ w, h, proj, grid, terrainSvg, terrainPhoneSvg, linesSvg }`. A line set is `{ name, lines: {lon, lat}[][], minStep, …layer style }`; `renderMap` projects, runs `toPathD`, and calls `linesSvg`. `encodePng` may return a string or a Promise (Node passes `pngDataUrl`, the browser an async encoder). Label placement stays with the caller (Atlas) or `compose` (poster). This departs from the spec's "render returns … placed labels": the Atlas places labels at two scales and the poster at poster scale, so placing them in `renderMap` would mean three code paths in one function. Record it as a `Ruling:`.

- [ ] **Step 1: Write the failing tests.** `lines.test.mjs`: before touching `paths.mjs`, write today's `tracksSvg` output for a fixed tiny input (two runs, one lift, `runWidth: 2.2`, `runOpacity: 0.45`) to `scripts/ski/test/fixtures/tracks-small.svg`; assert the new `tracksSvg` from `lines.mjs` equals it; assert `linesSvg` with two layers where only the second is inked puts only the second inside `filter="url(#ink)"`. `render.test.mjs`: `renderMap` on the 6 km test frame with an in-memory getter and one line set returns `w`/`h` equal to `elevationGrid`'s, a `terrainSvg` containing `<path d="` and a `linesSvg` containing the line set's path.
- [ ] **Step 2: Run** both tests. Expected: FAIL.
- [ ] **Step 3: Implement**, then rewrite `build.mjs` so region panels, overview and Swiss detail each call `renderMap` (Node: `getTile = diskTiles(TILE_DIR, z)`, `encodePng = pngDataUrl`) and write the returned strings to the same files as today. `build.mjs` keeps statistics, label placement, ridges and `atlas.json` assembly.
- [ ] **Step 4: Run** `npm run test:ski`. Expected: all pass.
- [ ] **Step 5: Run** `npm run ski:build && node scripts/ski/snapshot.mjs check <workspace>/baseline.json && npm run build`. Expected: exit 0; site builds.
- [ ] **Step 6: Commit** `git commit -m "Draw every ski map through one renderMap"`.

### Task 5: Hand-set label sides become data (the one deliberate Atlas change)

**Files:**
- Modify: `src/lib/atlas/labels.mjs`, `scripts/ski/config.mjs` (new `LABEL_SIDES`), `scripts/ski/build.mjs`, `src/components/ski/RegionMap.astro` (drop its `labelSide` table, use the side from data)
- Test: `scripts/ski/test/peaks.test.mjs` (labels), `scripts/ski/test/atlas.test.mjs`

**Interfaces:**
- Produces: `labelBox(mark, pxPerUnit, side)` accepts `'t' | 'tl' | 'tr'` with geometry matching the `.mark.side-t/-tl/-tr` CSS in `RegionMap.astro` (lines ~78–100: above the symbol, centred / ending at it / starting at it). `labelSide` and `placeLabels` still try only `r, l, b, br, bl` automatically. `LABEL_SIDES: Record<name, side>` holds the 28 entries from `RegionMap.astro` verbatim. The build uses `LABEL_SIDES[name] ?? computed side` and logs `warn label <name>: hand-set side <s> collides` when a hand-set box hits another label or dot at phone scale (no silent change).

- [ ] **Step 1: Write the failing tests:** `labelBox for side t lies wholly above the mark` (box `y1 <= mark.y`), `tl ends at the mark, tr starts at it` (x extents); in `atlas.test.mjs`, `every hand-set label side from config is used in atlas.json` (for each `LABEL_SIDES` name present in a panel, its `side` equals the configured one).
- [ ] **Step 2: Run** `npm run test:ski`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement**; remove the table from `RegionMap.astro` so the component renders `side-${p.side}` only.
- [ ] **Step 4: Run** `npm run ski:build && npm run test:ski && npm run build`. Expected: all pass; build log lists any hand-set collisions (record them in the ledger; do not change sides without the user).
- [ ] **Step 5: Browser check** `/ski/` at 1440 × 900 and 375 × 812: every region's labels sit where they sat before this task (compare screenshots taken before Step 3 at the same scroll positions).
- [ ] **Step 6: New baseline** `node scripts/ski/snapshot.mjs write <workspace>/baseline.json` (only `atlas.json` should differ from the old one; check with `check` before overwriting).
- [ ] **Step 7: Commit** `git commit -m "Keep hand-set label sides in the data and collision-check them"`.

### Task 6: Resort index from OpenSkiMap

**Files:**
- Create: `src/lib/atlas/names.mjs`, `scripts/ski/resort-index.mjs`, `scripts/ski/build-resort-index.mjs`, `public/ski/make/resorts.json` (generated, committed)
- Modify: `package.json` (script `"ski:resorts": "node scripts/ski/build-resort-index.mjs"`)
- Test: `scripts/ski/test/resort-index.test.mjs`, `scripts/ski/test/fixtures/ski-areas-small.geojson`

**Interfaces:**
- Produces: `latinName(name: string) → string | null` (split on commas, trim, first part whose letters are all Latin/Latin-ext; `null` if none) in `names.mjs` (shared with Task 7).
- Produces: `queryBox(feature, { padM = 2000, capKm = 40 }) → { w, e, s, n }`: polygon/multipolygon bbox; for points, the square of half-side `hypot(rotatedWidthMeters, rotatedHeightMeters) / 2` around `viewportHint.center`, or ± 5 km when there is no hint; then padded by `padM`; then each side capped at `capKm` around the centre.
- Produces: `indexEntry(feature) → { id, name, locality, region, country, at: [lon, lat], box: [w, s, e, n], conv, km: { novice?, easy?, intermediate?, advanced?, expert?, freeride? }, top }` (`at` = the point, or the mean of a polygon's outer-ring vertices, where the resort dot is drawn; box and `at` rounded to 3 decimals, km to 0.1, `top` = rounded max of `statistics.maxElevation` and `statistics.lifts.maxElevation`); `buildIndex(featureCollection, downloaded: 'YYYY-MM-DD') → { source: 'OpenSkiMap', downloaded, resorts }`, keeping features with `downhill` in `activities`, `status === 'operating'`, downhill run statistics, and a non-null `latinName`; sorted by name.
- CLI: `npm run ski:resorts -- --in data-raw/ski/openskimap/ski_areas.geojson --out public/ski/make/resorts.json --date YYYY-MM-DD`.

- [ ] **Step 1: Write the fixture** (six features: Alpine polygon with stats; point with `viewportHint`; point without hint; Japanese `'白馬八方尾根, Hakuba Happo One'`; Chinese-only name; `status: 'abandoned'`; plus one nordic-only) **and the failing tests**: `latinName` cases (`'白馬八方尾根, Hakuba Happo One' → 'Hakuba Happo One'`, `'Méribel' → 'Méribel'`, `'圣洁摇篮山滑雪场' → null`); `queryBox` for polygon (bbox + 2 km), point with hint, point without hint (10 km + 4 km square), and a 100 km polygon capped to 40 km; `buildIndex` keeps exactly the polygon, both points and Hakuba; `indexEntry` rounding, `at` for point and polygon, and `top`.
- [ ] **Step 2: Run** `node --test scripts/ski/test/resort-index.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the test.** Expected: PASS.
- [ ] **Step 5: Generate:** download `https://tiles.openskimap.org/geojson/ski_areas.geojson` to `data-raw/ski/openskimap/` (once; ~21 MB), run the CLI with today's date. Expected: between 3 300 and 4 103 resorts (4 103 operating minus those without a Latin name), file ≤ 1 MB. Add a test `committed resort index is within budget and well formed` (size ≤ 1 MB, every entry has a 4-number box with w < e and s < n, includes "Zermatt" and "Niseko United").
- [ ] **Step 6: Commit** `git add src/lib/atlas/names.mjs scripts/ski package.json public/ski/make/resorts.json && git commit -m "Build a resort index from OpenSkiMap"`.

### Task 7: Search, Overpass and piste data

**Files:**
- Create: `src/lib/atlas/search.mjs`, `src/lib/atlas/overpass.mjs`, `src/lib/atlas/pistes.mjs`
- Modify: `scripts/ski/peaks.mjs` (its `overpass` becomes a call to the lib version with the Node `User-Agent` header)
- Test: `scripts/ski/test/search.test.mjs`, `scripts/ski/test/pistes.test.mjs`, `scripts/ski/test/fixtures/overpass-small.json`

**Interfaces:**
- Produces: `fold(s) → string` (NFD, strip combining marks, lower-case); `searchResorts(resorts, query, limit = 12) → entry[]`: every query token must prefix-match a word of `name`, `locality` or `country`; ranking: name-word matches before locality/country matches, then shorter names first.
- Produces: `async overpass(query, { fetch = globalThis.fetch, endpoint = 'https://overpass-api.de/api/interpreter', attempts = 3, headers = {}, sleep = ms => new Promise(r => setTimeout(r, ms)) }) → json`: POST form `data=<query>`; retries on network error, non-2xx, or non-JSON body, waiting `2000 * (attempt + 1)` ms; throws the last error.
- Produces: `pisteQuery({ w, e, s, n }) → string` returning, with `[out:json][timeout:25]` and `out geom;`: ways `piste:type=downhill`, ways `aerialway` excluding `pylon|station|goods`, nodes `natural=peak` with `name` and `ele`, bbox in Overpass order (s, w, n, e). `parsePistes(json) → { pistes: { difficulty, points: {lon, lat}[] }[], lifts: { points }[], peaks: { name, alt, lon, lat }[] }` with difficulty normalised to `easy | intermediate | advanced | freeride | unknown` (`novice`→easy, `expert`/`extreme`→advanced); peaks named through `latinName`, unnamed-in-Latin peaks dropped; `pisteLineSets(parsed) → lineSet[]` in draw order unknown/freeride, easy, intermediate, advanced, then lifts (styles from `PISTE_COLOURS`; pistes inked, lifts dotted grey as the Atlas lifts).

- [ ] **Step 1: Write the failing tests:** search — "meribel" → "Méribel" first; "niseko" → includes "Niseko United"; "trois vallees" → "Les Trois Vallées"; "zer" → "Zermatt…" first; empty query → `[]`. Overpass — a fake `fetch` returning 502, then an HTML body, then JSON: result is the JSON, `sleep` called with 2000 then 4000; three failures → throws, message contains the last status. Pistes — query string contains `(46,7.7,46.1,7.8)` (plain JS number formatting) for box `{w:7.7,e:7.8,s:46.0,n:46.1}`; the fixture parses into the expected difficulties, one lift, one Latin peak, one dropped non-Latin peak; `pisteLineSets` order and colours.
- [ ] **Step 2: Run** the three test files. Expected: FAIL.
- [ ] **Step 3: Implement**; switch `scripts/ski/peaks.mjs` to the lib `overpass` with `headers: { 'User-Agent': 'ski-atlas-build/1.0', Accept: 'application/json' }`.
- [ ] **Step 4: Run** `npm run test:ski`, then `npm run ski:build && node scripts/ski/snapshot.mjs check <workspace>/baseline.json`. Expected: all pass, snapshot exit 0 (peak caches are committed, so no network).
- [ ] **Step 5: Commit** `git commit -m "Add resort search and piste data from OpenStreetMap"`.

### Task 8: Poster model: panels, statistics, overview mode, scale rules

**Files:**
- Create: `src/lib/atlas/poster.mjs`
- Test: `scripts/ski/test/poster.test.mjs`

**Interfaces:**
- Consumes: `mergeOverlapping` (Task 2), index entries (Task 6).
- Produces: `groupPicks(entries) → { entries, box }[]` (boxes from `entry.box`, merged with `mergeOverlapping`; order = pick order of each group's first entry); `posterStats(entries) → { resorts, pisteKm, top }` (an entry is skipped when ≥ 80 % of its box area lies inside the box of another picked entry whose box is larger; `pisteKm` sums `km` of the rest, rounded to whole km; `top` = max `top`); `overviewMode(entries) → 'none' | 'terrain' | 'outline'` (1 entry → none; frame of all boxes wider or taller than 800 km → outline; else terrain); `panelScale(box) → { mPerUnit, zoom, step }`: `mPerUnit = max(28, longSideM / 700)`; `zoom` = the smallest z ≤ 12 (coarsest tiles) whose terrarium cell size at the box's middle latitude (`40075016.69·cos(lat) / (256·2^z)`) is ≤ `mPerUnit`; `step` = smallest of `[50, 100, 200, 250, 500, 1000]` ≥ `1.5 · mPerUnit`; `overviewScale(frame) → { mPerUnit, zoom, step }`: `mPerUnit = longSideM / 1000`, zoom by the same rule, `step` = smallest of `[250, 500, 1000, 2000]` ≥ `0.5 · mPerUnit`, else 2000 (outline overviews draw no contours) (the Atlas overview, 500 m per unit at z8 with 250 m contours, satisfies this rule); `outlineSvg(grid) → string`: the land outline of a low-zoom grid (`landPath`) filled pencil grey at 0.6 opacity, as `/ski/`'s `locator.svg`.

- [ ] **Step 1: Write the failing tests:** Zermatt and Breuil-Cervinia boxes overlapping → one group of two; Verbier separate → second group; Les Trois Vallées + Courchevel (box inside) → stats count only Les Trois Vallées; two partly overlapping areas → both counted; overviewMode for 1 / Alps-only / Alps+Niseko; `panelScale` for a 12 km box → `{ mPerUnit: 28, zoom: 12, step: 50 }`, for a 40 km box at 46° N → `mPerUnit ≈ 57`, `zoom` 11, `step` 100, and `tilesFor` of that 40 km box at that zoom ≤ 64 tiles (Review Focus 4); `overviewScale` for a 440 km × 260 km frame at 46° N → `mPerUnit` 440, zoom 8, step 250; for a 9000 km frame (Alps + Japan) → step 2000 and zoom ≤ 4; `outlineSvg` on a two-level synthetic grid (sea 0 m, land 500 m) contains one filled path with `fill="#D0D0CA"`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "Group picked resorts into poster panels with statistics and scales"`.

### Task 9: Poster layout

**Files:**
- Create: `src/lib/atlas/layout.mjs`
- Test: `scripts/ski/test/layout.test.mjs`

**Interfaces:**
- Produces: `layoutPoster({ panels: { w, h }[], overview: { mode, w?, h? } }) → { page: { w: 1000, h: 1414.2 }, title, stats, overview?, cells: { x, y, w, h, map: { x, y, w, h } }[], legend, attribution }`. Margins 60; columns: 1 panel → 1, 2–4 → 2, 5–9 → 3; each map keeps its panel's aspect ratio inside its cell; the overview takes at most 32 % of the page height and shrinks first when space runs out; legend and attribution sit at the bottom margin.
- Produces: `layoutMaps({ panels, overview, only?: index }) → same shape without title, stats, legend` (attribution kept as a line under each map).

- [ ] **Step 1: Write the failing tests:** for 1, 2, 3, 5 and 9 panels with mixed aspect ratios (0.6, 1, 1.6) and each overview mode: no two boxes overlap, every box lies inside the page minus margins, each `map` aspect equals its panel's within 0.5 %, every map's longer side is at least 180 units; for 1 panel and mode none the single map is at least 700 units wide; `layoutMaps` with `only: 2` returns one cell.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "Lay out the ski poster"`.

### Task 10: Compose one self-contained SVG

**Files:**
- Create: `src/lib/atlas/compose.mjs`, `scripts/ski/fonts.mjs` (Node helper for tests: base64 of the three woff2 files)
- Test: `scripts/ski/test/compose.test.mjs`

**Interfaces:**
- Consumes: `layoutPoster`/`layoutMaps` (Task 9), `renderMap` outputs (Task 4), `labelBox`/`placeLabels` (Tasks 2 and 5), `PALETTE`.
- Produces: `scopeIds(svg, prefix) → svg` (rewrites every `id="x"` and `url(#x)` / `href="#x"` to `prefix-x`); `composePoster({ layout, title, stats, overview, panels, fonts }) → string` and `composeMaps({ layout, overview, panels, fonts }) → string`, where a panel is `{ numeral, name, country, terrainSvg, linesSvg, w, h, marks: { kind: 'resort' | 'peak', name, alt?, x, y }[], mPerUnit }`, the overview is `{ mode, terrainSvg?, outlineSvg?, w, h, dots: { x, y, numeral }[] }`, and `fonts = { plex: base64, plexItalic?: base64, fondamento: base64 }`.
- Draws, inside one `<svg viewBox="0 0 1000 1414.2">`: paper background and grain (an `feTurbulence` texture matching the `/ski/` grain), terrain and lines as nested `<svg>` elements with scoped ids, resort dots (dark red, as `/ski/`), peak triangles with names and altitudes, labels at the sides `placeLabels` picks at poster scale, Fondamento numerals, a scale bar per map (round distance ≈ 20 % of the map width, alternating fill as the `/ski/` scale bars), title, statistics row ("N resorts · X km of pistes · highest point Y m"), legend (four difficulty swatches + lift), attribution. Fonts embedded as `@font-face` with `data:font/woff2;base64,…`.

- [ ] **Step 1: Write the failing tests** using small synthetic panels (a 100 × 80 terrain stub with `<defs><mask id="fade">` and a lines stub with `filter id="ink"`): the poster SVG contains no `http:`/`https:` and no `/ski/` reference outside the attribution text; every `id="…"` value is unique; it contains each resort name, each numeral, the statistics string, the legend labels and the attribution; it declares the three `@font-face` rules with `data:font/woff2;base64`; `composeMaps` contains no title or statistics string; `scopeIds` rewrites `url(#ink)` and `href="#fade"`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** Grain and scale-bar look: copy the values from `src/components/ski/SkiDefs.astro`, `src/pages/ski.astro` and the `.scale` styles of `RegionSection.astro` / `Detail.astro`.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Visual check:** add a dev script `scripts/ski/poster-sample.mjs` that composes a poster for three Atlas panels from cached tiles and committed OSM peak caches (pistes from `fixtures/overpass-small.json`) and writes `tmp/poster-sample.svg`; open it in the browser pane and confirm it reads as the `/ski/` style (no network).
- [ ] **Step 6: Commit** `git commit -m "Compose the ski poster as one self-contained SVG"`.

### Task 11: Browser runtime: tiles, cache, worker, PNG

**Files:**
- Create: `src/lib/atlas/browser/tiles.mjs`, `src/lib/atlas/browser/cache.mjs`, `src/lib/atlas/browser/worker.mjs`, `src/lib/atlas/browser/raster.mjs`
- Test: `scripts/ski/test/raster.test.mjs`

**Interfaces:**
- Produces: `fetchTiles(list) → Map<'z/x/y', Uint8ClampedArray>` (fetch → `createImageBitmap` → `OffscreenCanvas.getImageData`, through the cache); `cached(key, producer)` over the Cache API (`'ski-poster-v1'`), used for tiles and Overpass responses (key `overpass:<resort id>`); `browserPng({ width, height, rgba }) → Promise<dataURL>`; worker protocol: request `{ id, frame, mPerUnit, refLat, zoom, terrain, tiles }` (tiles transferred), response `{ id, w, h, terrainSvg }` or `{ id, error }` (the worker runs the terrain half of `renderMap`; lines are added on the main thread); `pngSize(w, h, { maxPixels }) → { width, height }` (scales down proportionally to fit `maxPixels`, integers); `rasterise(svg, width, height) → Promise<Blob>` (SVG blob URL → `Image` → canvas → `toBlob('image/png')`).
- Phone cap: `maxPixels = matchMedia('(pointer: coarse)').matches ? 16_000_000 : 36_000_000`.

- [ ] **Step 1: Write the failing test** for the pure `pngSize`: 4961 × 7016 with 16 000 000 → width × height ≤ 16 000 000 and aspect preserved within 0.1 %; with 36 000 000 → unchanged.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** all four modules (only `pngSize` is unit-tested; the rest is checked in the browser in Task 12).
- [ ] **Step 4: Run** `npm run test:ski`. Expected: PASS (the boundary test covers `browser/` too: no Node imports).
- [ ] **Step 5: Commit** `git commit -m "Add the browser runtime for the ski poster"`.

### Task 12: The `/ski/make/` page

**Files:**
- Create: `src/pages/ski/make.astro`, `src/components/ski/make/Picker.astro`, `src/components/ski/make/Downloads.astro`, `src/lib/atlas/browser/app.mjs`
- Modify: `src/pages/ski.astro` (quiet link at the end: "Make one for the resorts you have skied →"), `scripts/ski/test/page.test.mjs`

**Interfaces:**
- Consumes: everything above. Loads `/ski/make/resorts.json` on page load.
- Page parts: search input with result list (keyboard navigable), chips for picks (max nine; a tenth pick shows "Up to nine resorts"), editable title (default: names joined by " · "), preview of the composed poster (inline SVG, scaled to the column), per-resort status (loading / drawn / "Piste data unavailable, try again" with a retry button), downloads (Poster | Maps only; SVG | PNG; for Maps only "All" or one panel), a privacy line ("Your choices stay in this browser. The map data servers see which areas are drawn."), attribution. Body class `ski-page`, same fonts and palette as `/ski/`; not in the header nav.

- [ ] **Step 1: Write the failing page tests** (after `npm run build`): `dist/ski/make/index.html` exists; it contains the search input, the privacy line and the attribution; `dist/ski/index.html` links to `/ski/make/`; the header nav of `dist/index.html` does not link to `/ski/make/`.
- [ ] **Step 2: Run** `npm run build && node --test scripts/ski/test/page.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm run build && npm run test:ski`. Expected: PASS.
- [ ] **Step 5: Browser checks** (dev server via `preview_start`), each with a screenshot: (a) Zermatt, Breuil-Cervinia, Verbier, Les Trois Vallées, Courchevel → four panels (Zermatt/Cervinia merged), Courchevel not double-counted, terrain overview; (b) add Niseko United → outline overview; (c) Zermatt alone → no overview, one large panel; (d) forced Overpass failure (block the endpoint in devtools or point `endpoint` at a 503) → panel note, poster still downloads, retry recovers; (e) downloads: SVG opens standalone with no network requests and correct fonts; PNG size 4961 × 7016 on desktop and ≤ 16 MP at 375 × 812 with touch emulation; (f) phone layout at 375 × 812 has no horizontal overflow.
- [ ] **Step 6: Commit** `git commit -m "Add the ski poster tool at /ski/make/"`.

### Task 13: Close out

**Files:**
- Modify: `docs/superpowers/specs/2026-12-20-ski-poster-tool-design.md` (addendum: anything the build changed, the rulings), `README.md` (one paragraph: `npm run ski:resorts`, data sources)

- [ ] **Step 1:** Run `npm run test:ski && npm run ski:build && node scripts/ski/snapshot.mjs check <workspace>/baseline.json && npm run build`. Expected: all green, snapshot exit 0.
- [ ] **Step 2:** Write the addendum and README paragraph.
- [ ] **Step 3: Commit** `git commit -m "Document the ski poster tool"`.
