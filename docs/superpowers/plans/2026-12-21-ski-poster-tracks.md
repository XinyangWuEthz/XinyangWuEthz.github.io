# Ski Poster Tracks Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A visitor drops GPX/FIT files on `/ski/make/` and gets a poster of the resorts they skied with their own runs and numbers; downloads gain JPG (replacing PNG), a phone size and size hints.

**Architecture:** Four new pure modules (`days` reads and judges a file's content, `match` finds resorts, `tracks` turns days into line layers and numbers, `sizes` estimates bytes) plus one browser module (`browser/files`: unzip, folders, on-demand FIT library). `app.mjs` holds the days in its state, derives the automatic picks from them, and passes each panel its days when composing.

**Tech Stack:** Astro 5, plain ES modules, node:test, `fit-file-parser` 7.1 (dynamic import), `DecompressionStream`.

**Spec:** `docs/superpowers/specs/2026-12-21-ski-poster-tracks-design.md`

## Global Constraints

- Everything runs in the browser. Track points never go into a request; map data requests use resort boxes only.
- `src/lib/atlas/**` imports no `node:*`, `fs`, `path`, `pngjs`, `sharp`, `scripts/` or `config.mjs`. Every new file there is added to `FILES` in `scripts/ski/test/lib-boundary.test.mjs`.
- `data-raw/` holds personal GPS data: never open, stage, print or commit it. Tests use synthetic tracks only. Stage explicit paths.
- With no days added, `posterSvg` output is byte-identical to before for the same picks, page and kind.
- `fit-file-parser` is loaded by `import()` only when a FIT file is read; it must not be in the page's first script.
- Page units: short side 1000. Nine resorts at most (`MAX_PICKS`). JPEG quality 0.92.
- Text on the page is English, in the page's existing type and colours. Thousands on the poster use U+2009.
- Tests: `npm run test:ski`; page tests need `npm run build` first. Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **A watch left running on the drive home.** The drive must not add resorts, and no point outside the panel may appear in the SVG source. (Tests: Task 6 "a drive home adds no resort", Task 7 "points outside the frame are not in the lines".)
2. **The same day twice**, as one file dropped twice or as GPX and FIT. Counted and drawn once. (Task 5 "the same day twice".)
3. **A folder with more than 100 files.** `readEntries` returns at most 100 per call; all must be read. (Task 8 "a folder is read to the end".)
4. **Files dropped before the resort index has loaded, or beside the drop area.** The first wait for the index; the second must not make the browser leave the page. (Task 9 Steps 3 and 6.)
5. **GPX points without altitude or time.** Missing altitude must not look like a lift; no times gives a reason, not a crash. (Task 5 "gaps in the data".)

---

### Task 1: JPG replaces PNG

**Files:** Modify `src/lib/atlas/browser/app.mjs` (`downloadSpec`, download handler), `src/components/ski/make/Downloads.astro`. Test `scripts/ski/test/make-app.test.mjs`, `make-page.test.mjs`.

**Interfaces:** Produces `downloadSpec(...).format ∈ 'pdf' | 'jpg' | 'svg'`, default `'pdf'`.

- [ ] **Step 1: Tests.** In `make-app.test.mjs` change the `downloadSpec` test's `format: 'png'` to `'jpg'` (input and expected) and add: `format: 'png'` as input gives `'pdf'`. In `make-page.test.mjs` the format radios become `['pdf', 'jpg', 'svg']`, the label list has `'JPG'` instead of `'PNG'`, and the downloads section contains no `PNG`.
- [ ] **Step 2: Run** `npm run build && npm run test:ski`. Expected: those tests FAIL.
- [ ] **Step 3: Implement.** In the handler make the JPEG once (`rasterise(..., { type: 'image/jpeg', quality: 0.92 })`); `jpg` saves it as `${name}.jpg`, `pdf` wraps it. Copy: font note ends "or use the PDF."; phone note starts "On a phone the JPG and PDF are smaller (about 16 megapixels)."
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** "Offer JPG instead of PNG".

### Task 2: The phone size

**Files:** Modify `src/lib/atlas/paper.mjs`, `src/lib/atlas/browser/app.mjs`, `Downloads.astro`. Test `paper.test.mjs`, `make-app.test.mjs`, `make-page.test.mjs`.

**Interfaces:**
- `PAPER_SIZES` gains `{ id: 'phone', group: 'screen', label: 'Phone · 1080 × 1920', px: [1080, 1920] }` as its last entry.
- `pageFor('phone', anyOrientation)` → `{ w: 1000, h: 1777.8, px: { w: 1080, h: 1920 }, id: 'phone', orientation: 'portrait' }` (no `mm`). Paper pages have no `px`.
- `formatsFor(page): string[]` in `paper.mjs`: `['jpg', 'svg']` with `page.px`, else `['pdf', 'jpg', 'svg']`.

- [ ] **Step 1: Tests.**
```js
const p = pageFor('phone', 'landscape');
assert.deepEqual(p, { w: 1000, h: 1777.8, px: { w: 1080, h: 1920 }, id: 'phone', orientation: 'portrait' });
assert.equal(sharpnessLine(p, { width: 1080, height: 1920 }), 'Phone · 1080 × 1920 px');
assert.equal(sharpnessLine(p, null), 'Phone · 1080 × 1920 px');
assert.equal(fileSuffix(p), '-phone');
assert.deepEqual(formatsFor(p), ['jpg', 'svg']);
// make-app
assert.deepEqual(pngSizeFor('<svg viewBox="0 0 1000 1777.8">', 16_000_000, p), { width: 1080, height: 1920 });
assert.match(physicalSvg('<svg viewBox="0 0 1000 1777.8" width="1000" height="1777.8">', p), /width="1080" height="1920"/);
assert.equal(ridgeScale(900, p, 300), 2);
// downloadSpec: paper 'phone' with format 'pdf' gives format 'jpg'
```
  Also: 13 sizes, groups `['a','cm','in','screen']`; `layoutPoster` on the phone page with 1, 4 and 9 square panels keeps every cell inside the page; the built page has an optgroup "Screen" last.
- [ ] **Step 2: Run** `npm run build && npm run test:ski`. Expected: new tests FAIL.
- [ ] **Step 3: Implement.** The handler already uses `px?.dpi ?? 300`; `ridgeScale` returns 2 for `page.px` before reading `mm`. In `renderDownloads`: hide the orientation choice and the PDF label on the phone page, and if PDF is checked, check JPG. Going back to a paper size keeps the checked format. The cramped note stays hidden on the phone page.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** "Add a phone-screen size".

### Task 3: The preview shows the chosen maps; formats show their size

**Files:** Create `src/lib/atlas/sizes.mjs`. Modify `app.mjs`, `Downloads.astro`, `lib-boundary.test.mjs`. Test: create `scripts/ski/test/sizes.test.mjs`; extend `make-app.test.mjs`, `make-page.test.mjs`.

**Interfaces:** `sizes.mjs` exports
- `JPEG_BYTES_PER_PX = 0.18` (measured: A2 0.178, A1 0.175, 50 × 70 cm 0.18) and `FONT_BYTES = 133_624` (the three embedded fonts in base64).
- `jpegBytes({ width, height }): number`
- `svgBytes({ previewLength, prints, scales }): number` = previewLength + FONT_BYTES + Σ over prints of (png.length + paper.length) × (scale / 2)², scale from `scales.get(key) ?? 2`.
- `sizeHint(bytes): string`: `'under 1 MB'` below 1e6, else `` `about ${Math.round(bytes / 1e6)} MB` ``.

- [ ] **Step 1: Tests.** `sizeHint(jpegBytes({ width: 4961, height: 7016 })) === 'about 6 MB'`; `sizeHint(jpegBytes({ width: 1080, height: 1920 })) === 'under 1 MB'`; `svgBytes` with one print (`png` 100 chars, `paper` 50) at scale 4 and previewLength 1000 equals `1000 + FONT_BYTES + 600`; `FONT_BYTES` is within 1 % of `4 * Math.ceil(size / 3)` summed over the three files named in `FONT_FILES` under `public/fonts` (the test may use `fs`). `previewSvg({ ..., kind: 'maps', only: 1 })` contains panel II's name and not panel I's. Page: each format label holds `<span class="size" data-size="pdf|jpg|svg">`.
- [ ] **Step 2: Run** `npm run build && npm run test:ski`. Expected: FAIL.
- [ ] **Step 3: Implement.** One `readControls()` in `start()` feeds `downloadSpec` for both the click and the preview; `renderPreview` passes `kind`, `only`, `page` and stores the string's length, then refreshes the size spans. Changes to `dl-kind` and the Maps select also call `schedulePreview(0)`. With no picks the size spans are empty.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** "Preview the chosen maps and show file sizes".

### Task 4: Large resorts in the empty search box

**Files:** Modify `src/lib/atlas/search.mjs`, `app.mjs`, `Picker.astro` (heading style). Test `search.test.mjs`.

**Interfaces:** `largestResorts(resorts, limit = 12): resort[]`, most piste km first, ties by name.

- [ ] **Step 1: Test** on the real index: 12 results, `km` sums never increase, the first is `Dolomiti Superski`; it does not change the input array.
- [ ] **Step 2: Run** `node --test scripts/ski/test/search.test.mjs`. Expected: FAIL, no such export.
- [ ] **Step 3: Implement.** Focus, click or clearing the box with an empty query lists them with `state.active = -1` (Enter then picks nothing) under a first row "Large resorts" with `role="presentation"`. `renderResults` must find the active row by its id, since `children[i]` is now off by one. Escape closes the list; after a pick it stays closed until the next click or key.
- [ ] **Step 4: Run** `npm run test:ski`. Expected: PASS.
- [ ] **Step 5: Commit** "Suggest large resorts before anything is typed".

### Task 5: Read days from GPX and FIT

**Files:** Create `src/lib/atlas/days.mjs`. Modify `scripts/ski/fit.mjs` (import the mapping, re-export `skiTotals`), `lib-boundary.test.mjs`. Test: create `scripts/ski/test/days.test.mjs`.

**Interfaces:** `days.mjs` exports
- `SKI_SPORTS = ['alpine_skiing', 'snowboarding']`
- `skiTotals(sessions, sports = ['alpine_skiing']): { distance, descent }` (moved; the Atlas keeps the default)
- `pointsFromFit(data): Point[]` with `Point = { lon, lat, alt, t }`, `t` in seconds (moved from `readActivity`)
- `localDate(t, lon): 'YYYY-MM-DD'` at offset `Math.round(lon / 15)` hours
- `daysFromGpx(text)` and `daysFromFit(data)`, both → `{ days: Day[], reason: string | null }`, `Day = { date, points, totals: { distance, descent } | null }`
- `isDuplicate(day, days): boolean`: time spans overlap by more than half of the shorter one
- `REASONS = { unreadable: 'could not read', notSki: 'not a ski day', noResort: 'no resort found', duplicate: 'already added' }`

- [ ] **Step 1: Tests.** A helper `skiPoints({ lon, lat, t0, laps })` makes a lift (+400 m in 300 s) then a run (−400 m in 400 s) per lap, one point every 5 s, and `gpx(points, type)` writes them as text.
  - "a GPX ski day": type `alpine_ski` gives one day, right date, `totals: null`, same point count.
  - "not a ski day": type `running`; type absent with a hike (+0.2 m/s up, then down); type `hiking` with ski-like points. Each gives `days: []` and `REASONS.notSki`. A numeric type (`<type>9</type>`) counts as absent.
  - "two dates in one GPX" gives two days.
  - "local dates": 2026-01-11T23:30Z at lon 140.7 is `2026-01-12`; 2026-01-12T02:00Z at lon −106.4 is `2026-01-11`.
  - "gaps in the data": points without `ele` take the previous altitude, so no lift appears from them; a GPX without any `time`, and text that is not GPX, give `REASONS.unreadable`.
  - "FIT": `daysFromFit({ records, sessions })` with sport `snowboarding` sums its totals; only `running` sessions give `notSki`; no sport at all falls back to the GPX rule.
  - "the same day twice": `isDuplicate` is true for the same points and for a copy sampled every 15 s, false for the afternoon after a morning.
- [ ] **Step 2: Run** `node --test scripts/ski/test/days.test.mjs`. Expected: FAIL, module missing.
- [ ] **Step 3: Implement.** Read GPX with regular expressions (the library runs in Node too): `<trkpt>` attributes in either order and either quote, namespace prefixes allowed, `ele`, `time`, and the first `<type>` inside `<trk>`. Ski rule for GPX: the type, if present and not a number, matches `/ski|snowboard/i`; and `splitRunsLifts` finds a lift and `countRuns(runs) >= 1`. Points sort by `t` and group by `localDate`.
- [ ] **Step 4: Run** `npm run test:ski`. Expected: PASS, including the unchanged `stats.test.mjs`.
- [ ] **Step 5: Commit** "Read ski days from GPX and FIT data".

### Task 6: Match days to resorts

**Files:** Create `src/lib/atlas/match.mjs`. Modify `lib-boundary.test.mjs`. Test: create `scripts/ski/test/match.test.mjs`.

**Interfaces:**
- `matchDay(points, resorts): { ids: string[], options: string[] }`. `points` are the trimmed points. `options`: ids of all boxes holding ≥ 80 % of them, best score first (for the row's select). No match gives two empty arrays.
- `autoPicks({ days, manualIds, dismissedIds, max }): { add: string[], left: string[] }`, days as `{ date, resorts: string[] }`. Free places = `max − manualIds.length`; the resorts with the most distinct dates get them (ties: earlier first date); `add` is in order of first date, `left` holds the rest. Manual and dismissed ids appear in neither.

- [ ] **Step 1: Tests**, on the real `public/ski/make/resorts.json`. A day at a spot is 200 points within ±0.01° of it (fixed pattern, no randomness).
```js
const SPOTS = [
  [9.855, 46.775, 'Jakobshorn'], [9.805, 46.835, 'Parsenn'], [9.82, 46.74, 'Rinerhorn'], [11.755, 46.545, 'Val Gardena'],
  [11.90, 46.55, 'Alta Badia'], [10.135, 47.215, 'Lech/Zürs'], [6.64, 45.405, 'Courchevel'], [6.58, 45.39, 'Méribel'],
  [13.38, 47.335, 'Flachau'], [6.69, 45.51, 'La Plagne'], [140.685, 42.86, 'Niseko United'], [-106.36, 39.61, 'Vail'],
];   // the first id's name equals the third value
```
  - Jakobshorn's `options` include Parsenn. A day in the sea matches nothing.
  - "a day across resorts": half the points at Val Gardena, half at Alta Badia, against an index without Dolomiti Superski, gives both ids.
  - "a drive home adds no resort": 85 % of the points at Vail and 15 % along a line to Denver (−104.99, 39.74) gives only Vail; so does 75 % and 25 % when no box on the way holds 10 %.
  - `autoPicks`: 11 resorts, two manual, max 9 gives 7 in `add` in order of first date and 2 in `left`; a dismissed id is in neither.
- [ ] **Step 2: Run** `node --test scripts/ski/test/match.test.mjs`. Expected: FAIL, module missing.
- [ ] **Step 3: Implement** the spec's §2 rule: score = km from the median point (median lon, median lat) to `at` + 0.04 × √(box km²). Test boxes against the day's bounding box first; only the survivors count points.
- [ ] **Step 4: Run.** Expected: PASS. If a spot misses, report it; do not tune the constant to one spot without re-running all.
- [ ] **Step 5: Commit** "Match ski days to resorts".

### Task 7: Draw tracks and numbers on the poster

**Files:** Create `src/lib/atlas/tracks.mjs`. Modify `src/lib/atlas/compose.mjs` (`caption`, `legend`, `composePoster`), `app.mjs` (`posterSvg`, `composePanels`, `panelLines`), `lib-boundary.test.mjs`. Test: create `scripts/ski/test/tracks.test.mjs`; extend `compose.test.mjs`, `make-app.test.mjs`.

**Interfaces:** `tracks.mjs` exports
- `prepareDay(day): day & { full: {runs, lifts}, drawn: {runs, lifts}, trimmed: Point[] }` (`full` from all points, `drawn` from `trimEnds`)
- `clipToFrame(segments, frame): Point[][]`: only points inside `{ w, e, s, n }`; a segment that leaves and returns becomes two; pieces under 2 points go
- `runOpacity(dayCount)` = `max(0.3, 0.9 / √dayCount)`, to 2 decimals
- `trackLineSets({ pistes, lifts, runs, rides, dayCount })`, same shape as `pisteLineSets`: `pistes` (all, `#C4C3BC`, width 1.2, opacity .9, ink), the resort's lifts (`LIFT_LAYER`), `runs` (`PALETTE.klein`, width 3.1, `runOpacity`, ink, round joins), `rides` (`PALETTE.ink`, width 1.9, dash `.1 5`, opacity .9)
- `panelNumbers(days, panel, panelCountOf): { days, km, m }`, `panelCountOf(day)` = panels the day is drawn on
- `numbersLine({ days, km, m }): string`

`posterSvg` takes `days` (prepared days with `id` and `resorts`), default `[]`. Compose panels gain `numbers?: string`; `composePoster` gains `legend: 'pistes' | 'mixed' | 'tracks'`, default `'pistes'`.

- [ ] **Step 1: Tests.**
  - `numbersLine({ days: 4, km: 86.04, m: 14230 }) === '4 DAYS · 86 KM · 14\u2009200 M'`; `{ days: 1, km: 7.46, m: 940 }` gives `'1 DAY · 7.5 KM · 900 M'`; 123.4 km gives `123 KM`.
  - `runOpacity(1) === 0.9`, `runOpacity(4) === 0.45`, `runOpacity(30) === 0.3`.
  - `panelNumbers`: a FIT day uses its totals; a GPX day the length of `full.runs` and the sum of `max(0, first.alt − last.alt)`; two days on one date count as 1 day with both distances; a day on two panels uses only its drawn runs clipped to this panel, even with totals.
  - "points outside the frame are not in the lines": a day with a tail 30 km outside the frame gives the same `panelLines` string as the day without the tail.
  - "no days, no change": `posterSvg(args) === posterSvg({ ...args, days: [] })`, and with a day on panel I only, panel II's lines and caption are the same as without days. The existing compose tests pass unedited.
  - With a day, panel I's lines hold `#C4C3BC` and `#1237B0` and not `#B43521`; the caption holds `SWITZERLAND · 1 DAY · `.
  - Caption in a narrow cell: when country and numbers do not fit at size 7.5, only the numbers show, whole.
  - Legend: `mixed` has the five entries plus "Your runs" and "Your lifts" and ends inside the legend box; `tracks` has "Pistes", "Lift", "Your runs", "Your lifts".
  - The memo: the same plan with one more day redraws the panel's lines.
- [ ] **Step 2: Run** `node --test scripts/ski/test/tracks.test.mjs scripts/ski/test/compose.test.mjs scripts/ski/test/make-app.test.mjs`. Expected: new tests FAIL.
- [ ] **Step 3: Implement.** A panel's days are those with a resort among `panel.entries`. The panel memo key gains the day ids; with no days it is unchanged. `legend` is `tracks` when every panel has days, `mixed` when some do.
- [ ] **Step 4: Run** `npm run test:ski`. Expected: PASS.
- [ ] **Step 5: Commit** "Draw your runs and numbers on the poster".

### Task 8: Read dropped files in the browser

**Files:** Create `src/lib/atlas/browser/files.mjs`. Modify `lib-boundary.test.mjs`. Test: create `scripts/ski/test/files.test.mjs`.

**Interfaces:**
- `isTrackFile(name): boolean` for `.gpx`, `.fit`, `.gpx.gz`, `.fit.gz`, any case
- `readDays(file, { loadFit } = {}): Promise<{ days, reason }>`; never rejects (a failure gives `REASONS.unreadable`). `loadFit` defaults to `() => import('fit-file-parser')`
- `droppedFiles(dataTransfer): Promise<File[]>`, folders walked to any depth

- [ ] **Step 1: Tests** (Node has `File`, `DecompressionStream`): a `.gpx` and the same text gzipped as `.GPX.GZ` give equal days; a FIT file written with `FitEncoder` from `fit-file-parser/encoder` (file_id, a session with sport 13 and totals, records with positions in semicircles) gives one day with those totals; a GPX never calls `loadFit`; a truncated gzip and random bytes named `.fit` give `REASONS.unreadable`. "a folder is read to the end": a fake directory entry whose reader returns 100, 100, 30 and then 0 files gives 230. All entries are taken from `dataTransfer.items` before the first `await` (the fake empties `items` afterwards).
- [ ] **Step 2: Run** `node --test scripts/ski/test/files.test.mjs`. Expected: FAIL, module missing.
- [ ] **Step 3: Implement.** Use the parser options of `scripts/ski/fit.mjs`: `{ force: true, lengthUnit: 'm', mode: 'list' }`.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** "Read dropped GPX and FIT files in the browser".

### Task 9: The drop area on the page

**Files:** Create `src/components/ski/make/Days.astro`, `src/lib/atlas/browser/dayList.mjs`. Modify `src/pages/ski/make.astro`, `app.mjs`, `lib-boundary.test.mjs`. Test: create `scripts/ski/test/day-list.test.mjs`; extend `make-page.test.mjs`.

**Interfaces:** `dayList({ resorts, onChange })` in `dayList.mjs`, no DOM:
- `resorts(): Promise<resort[]>` resolves when the index has loaded
- `add(files): Promise<void>` reads one file at a time, calling `onChange` after each and yielding (`setTimeout 0`) between files
- `remove(rowId)`, `clear()`, `setResort(rowId, resortId)`
- `rows(): { id, file, date?, resortIds, options, reason? }[]`; `days(): prepared days with { id, resorts }`; `ignored(): number`; `busy(): { done, total } | null`

- [ ] **Step 1: Tests.** Two GPX files give two rows and two `onChange` calls or more; the same file again gives a row with `already added` and no new day; a hike gives a row with its reason; three `.jpg` files give no rows and `ignored() === 3`; `setResort` moves the day; `remove` drops the row and its day; `clear` during `add` stops the rest from being added; files added before `resorts()` resolves are matched once it does. Page: `#days-drop`, `#days-input` (`type="file"`, `multiple`, `accept=".gpx,.fit,.gz"`), `#days-list`, `#days-clear`, `#days-note` with `aria-live="polite"`; the privacy line reads "Your choices and files stay in this browser. The map data servers see which areas are drawn."; no `<script src>` or modulepreload on the page names a chunk containing `fit-file-parser`'s code (search the chunks for `developer_data_id`).
- [ ] **Step 2: Run** `npm run build && npm run test:ski`. Expected: FAIL.
- [ ] **Step 3: Implement `dayList` and the component.** Copy: label "Your days"; text "Drop GPX or FIT files here, or"; button "choose files"; small line "Export them from your watch or Strava. Folders work too." Rows read "12 Jan 2026 · Zermatt - Breuil-Cervinia" with a remove button, or "name.gpx: not a ski day"; the resort is a `<select>` when `options` has more than one id. The note shows "Reading 3 of 28…", then "212 other files ignored" and "Not on the poster (up to nine resorts): …" when they apply.
- [ ] **Step 4: Wire the picks in `start()`.** State gains `manual` and `dismissed` (sets of ids). `state.picks` = the picks already shown that are still wanted, in their order, then new `autoPicks` ids. Searching for a resort makes it manual and undoes a dismissal; removing a chip clears manual and dismisses it, and its days stay in the list. `data()` passes `days`.
- [ ] **Step 5: Run** `npm run build && npm run test:ski`. Expected: PASS.
- [ ] **Step 6: Catch stray drops.** `dragover` and `drop` on the window call `preventDefault()` when the drag carries files; a drop anywhere on the page is read like one on the area.
- [ ] **Step 7: Commit** "Drop your ski days onto the poster".

### Task 10: README and a check in the browser

**Files:** Modify `README.md`.

- [ ] **Step 1:** In the Ski Poster Tool section: formats are PDF, JPG and SVG; the phone size; own days from GPX and FIT, read in the browser, not zip.
- [ ] **Step 2:** `npm run build && npm run test:ski`. Expected: all PASS.
- [ ] **Step 3: Check** on `npm run preview` with synthetic files made in the page (`new File([...])` through a `DataTransfer` on `#days-input`), never with `data-raw/`:
  - (a) two GPX days at Zermatt and one at Verbier add two maps with blue runs over grey pistes, and the numbers lines
  - (b) a FIT file loads the parser chunk only then (network list)
  - (c) phone JPG is 1080 × 1920 and readable; A2 JPG is under 10 MB; the size hints are within 2 MB of both
  - (d) "Maps only" with one map changes the preview
  - (e) removing a chip and the last day of a resort behave as in the spec
  - (f) no request URL or body contains track coordinates
  - (g) at 375 px wide the drop area and rows fit
- [ ] **Step 4: Commit** "Document your own days, JPG and the phone size".
