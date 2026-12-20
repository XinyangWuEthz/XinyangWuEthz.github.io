# Ski poster: ridge band and hardening — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An engraved mountain per resort in a band across the top of the poster, and a tool that never gets stuck: backup Overpass servers, timeouts, honest status and downloads, the remaining edge cases, and the link from `/ski/`.

**Architecture:** The Atlas engraving moves into the pure shared library (`src/lib/atlas/ridge.mjs`) with a resolution scale; a pure view chooser picks summit, bearing and relief; the existing module worker gains a `ridge` job; layout and compose swap the overview slot for a ridge band. Reliability changes live in `overpass.mjs`, `browser/tiles.mjs`, `browser/cache.mjs` and the page script.

**Tech Stack:** Astro 5, plain ES modules, node:test, Web Worker + OffscreenCanvas, Cache API.

**Spec:** `docs/superpowers/specs/2026-12-20-ski-poster-ridges-design.md` (and, where it does not change it, `docs/superpowers/specs/2026-12-20-ski-poster-tool-design.md` with its addendum).

## Global Constraints

- `src/lib/atlas/**` imports nothing from `node:*`, `fs`, `path`, `pngjs`, `sharp`, `scripts/` or `config.mjs` (`scripts/ski/test/lib-boundary.test.mjs`; add every new lib file to its FILES list).
- The Atlas output stays byte-identical: `node scripts/ski/snapshot.mjs check <workspace>/baseline.json` exits 0 after `npm run ski:build` (baseline written at Task 1 from this branch's base).
- Raw personal GPS data (`data-raw/`) is never staged, printed or committed. `data-raw` and `node_modules` in this worktree are symlinks; stage explicit paths only.
- Static GitHub Pages; everything client-side; up to nine resorts; Latin names only.
- Overpass endpoints, in order: `https://overpass-api.de/api/interpreter`, `https://overpass.openstreetmap.fr/api/interpreter`, `https://overpass.private.coffee/api/interpreter`, `https://overpass.kumi.systems/api/interpreter`; one attempt per endpoint; the page starts later requests at the endpoint that last answered. Requests one at a time.
- Copy (verbatim): "Piste data unavailable, try again"; "Map data unavailable, try again"; "Mountain view unavailable, try again"; "Some maps were still loading, so they are missing from this file."; "Some maps could not be drawn, so they are missing from this file."; "Make one for the resorts you have skied →"; privacy line "Your choices stay in this browser. The map data servers see which areas are drawn."
- Attribution string (`ATTRIBUTION` in `compose.mjs`) unchanged and on every download.
- PNG: poster long side 7016 px; `pngSize(..., { maxPixels: maxPixels() })` (36 MP desktop, 16 MP coarse pointer).
- Palette and fonts as `/ski/`; the band uses Fondamento numerals and the Atlas peak-label style.

## Review Focus

1. A panel whose piste data failed still gets its mountain (summit from terrain) and Retry of the pistes does not redraw a good mountain twice.
2. A removed pick never leaves the Overpass queue blocked, and its late answer never lands.
3. A summit near missing terrain (sea, coverage hole) never draws a mountain over a void: it shrinks, then fails with the note.
4. Nine panels: the band stays legible (slot ≥ ~130 units wide) and the maps keep `MIN_MAP_SIDE`.
5. The main Overpass server hanging (no response) costs at most one 30 s attempt before a backup answers.

---

### Task 1: Overpass endpoints, remarks and abort

**Files:** Modify `src/lib/atlas/overpass.mjs`, `scripts/ski/test/overpass.test.mjs` (create if absent; existing overpass tests may live in `peaks.test.mjs` — keep them passing).

**Interfaces:**
- Produces: `overpass(query, { fetch, endpoints = ENDPOINTS, endpoint, attempts = 3, headers, timeoutMs = 30000, sleep, signal })` → JSON. `endpoint` (single, legacy / dev hook) overrides `endpoints` when given. Export `ENDPOINTS`.
- Attempt i uses `endpoints[i % endpoints.length]`. A JSON body with `remark` matching `/runtime error/i` is a failed attempt (error message includes the remark). An aborted `signal` rejects at once with an `AbortError` and makes no further attempts.

- [ ] **Step 0:** Create the SDD baseline: `npm run ski:build && node scripts/ski/snapshot.mjs write <workspace>/baseline.json` (if `ski:build` changes tracked files, stop and report).
- [ ] **Step 1: Failing tests** with a fake `fetch`: (a) first endpoint times out (never resolves; `timeoutMs: 20`), second returns JSON → result from the second, URLs called in order; (b) runtime-error remark then good JSON → good JSON; (c) `signal` aborted during the first attempt → rejects with name `AbortError`, fetch called once; (d) `endpoint` given → only that URL used.
- [ ] **Step 2:** Run `node --test scripts/ski/test/overpass.test.mjs` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `npm run test:ski` → PASS.
- [ ] **Step 5:** Commit "Fall back to other Overpass servers and stop on abort".

### Task 2: No stuck requests

**Files:** Modify `src/lib/atlas/browser/tiles.mjs`, `src/lib/atlas/browser/cache.mjs`, `src/lib/atlas/browser/app.mjs`; tests in `scripts/ski/test/make-app.test.mjs` and a new `scripts/ski/test/browser-cache.test.mjs`.

**Interfaces:**
- `fetchTiles(list, { timeoutMs = 30000, fetch = globalThis.fetch } = {})`: each tile request aborts after `timeoutMs` and rejects with "terrain tile z/x/y: timed out".
- `cached(key, producer, { maxAgeMs } = {})`: stored responses carry an `x-cached-at` header; a hit older than `maxAgeMs` calls the producer again (and replaces the entry if ok; on producer failure the stale entry is returned). Overpass entries use `maxAgeMs: 30 * 864e5`; tiles none.
- Dev hook (local hosts only, as today): `?endpoints=a,b,…` sets the endpoint list (`?endpoint=x` keeps meaning a one-item list); `devEndpoint` becomes `devEndpoints(hostname, value)` → array or null.
- Page script: worker jobs time out after 90 s (reject, terminate and recreate the worker, other pending jobs rejected and re-queued as failed); removing a pick aborts its in-flight Overpass request through `signal` (Task 1). Pure helper `jobTimeout(ms)` or equivalent is fine; the observable contract is: a job with no reply ends as failed with Retry.

- [ ] **Step 1: Failing tests:** `fetchTiles` with a never-resolving fake fetch and `timeoutMs: 20` rejects with the message; `cached` with a fake `caches` (in-memory Map of Response) refetches an entry older than `maxAgeMs`, serves a fresh one, and serves the stale one when the producer rejects.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement (abort removal: pass an `AbortController` per in-flight piste job; on prune, abort it and let the queue continue; the aborted result is dropped, not shown as an error).
- [ ] **Step 4:** `npm run build && npm run test:ski` → PASS. **Step 5:** Commit "End every terrain and piste request: timeouts, abort on removal, piste cache expiry".

### Task 3: Honest status, downloads and small edge cases

**Files:** Modify `src/lib/atlas/browser/app.mjs`, `src/lib/atlas/pistes.mjs`, `src/components/ski/make/Picker.astro`, `src/components/ski/make/Downloads.astro` (and its status markup in `make.astro` if there); tests in `make-app.test.mjs`, `pistes.test.mjs`, `make-page.test.mjs`.

**Interfaces:**
- `resortStatus(pistes, terrain)`: 'waiting' when either step is queued and none is in flight; 'loading' when one is in flight; 'done'; 'error'.
- `downloadNotes({ plan, pistes, terrain, ridges, only })` → array of the two download notes (loading, failed) in that order, empty when complete. Replaces `stillLoading` at call sites.
- Panel `country`: distinct countries of its entries joined with " · ".
- `parsePistes`: difficulty looked up as `Object.hasOwn(DIFFICULTY, v)` on `v = String(tag).trim().toLowerCase()`; peaks also carry `prominence` (number or null) and `wikidata` (boolean).
- Status rows rendered keyed by row key and updated in place (text and button), not rebuilt; `#resort-status` has `aria-live="polite"`. The "No resorts found" element stays in the accessibility tree while empty (visually hidden, not `display:none`).

- [ ] **Step 1: Failing tests** for each pure function above (pistes done + terrain queued → 'waiting'; a failed panel → failed note; loading + failed → both notes; `{ CH, IT }` entries → "Switzerland · Italy"; difficulty " Expert " → advanced, "constructor" → unknown; peak prominence/wikidata parsed); page test: `#resort-status[aria-live=polite]`, `#resort-none` not `display:none` in CSS.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** `npm run build && npm run test:ski` → PASS.
- [ ] **Step 5:** Commit "Say what a download is missing and tidy status edge cases".

### Task 4: Shared engraving with a resolution scale

**Files:** Create `src/lib/atlas/ridge.mjs`; modify `scripts/ski/ridges.mjs`, `scripts/ski/test/lib-boundary.test.mjs`, `scripts/ski/test/ridges.test.mjs`.

**Interfaces:**
- `ridge.mjs` exports `VIEWS` (the nine hand-set views, unchanged values, keyed by region id), `project(grid, radius, bearing)`, `sampleFloor(height, width)`, `projectFaces(view, { scale = 1 })`, `engrave(view, { scale = 1 })` → `{ ink, silhouette, outline, width: 760*scale, height: 380*scale }` (`ink`/`silhouette` as `Uint8Array`).
- At scale k every pixel-space quantity divides by k (noise frequencies in x/y, the depth-scan step, edge-fade distances in pixels stay as shares of W/H); scale 1 output equals today's byte for byte.
- `scripts/ski/ridges.mjs` keeps `selectView` (with disk tiles), `mask` (sharp) and `writeRidge`, importing the rest.

- [ ] **Step 1: Failing test:** `engrave` from `ridge.mjs` on a synthetic cone grid at scale 1 equals the current `scripts/ski/ridges.mjs` output (capture the current buffer's SHA-256 into the test before moving code); at scale 2 the outline sampled every 2nd column matches the scale-1 outline within 2 px rows (scaled) for ≥ 95 % of columns.
- [ ] **Step 2:** Run → FAIL (module missing). **Step 3:** Move the code. **Step 4:** `npm run test:ski && npm run ski:build && node scripts/ski/snapshot.mjs check <workspace>/baseline.json` → PASS, snapshot identical.
- [ ] **Step 5:** Commit "Move the ridge engraving into the shared library".

### Task 5: Choosing the view

**Files:** Modify `src/lib/atlas/ridge.mjs`; test `scripts/ski/test/ridge-view.test.mjs`.

**Interfaces:**
- `chooseSummit({ box, peaks, views = VIEWS })` → `{ source: 'view', view }` | `{ source: 'peak', lat, lon, name, alt }` | `{ source: 'terrain' }`. Rules and order as in the spec (view inside box; prominence desc; wikidata; ele desc; ties by name).
- `ridgeView({ summit, grid, width = 6000, seed })` where `grid` is a `summitGrid` around the summit (z12): refine to the highest sample within 300 m; bearing = best of 16 by visible relief (hand-set views keep theirs); relief = max(300, 0.85 × visible relief) then ×1.15 until `outline` minimum ≥ 0.04 × height (≤ 8 steps); `sampleFloor` not finite → width × 0.75, at most twice, then return null. Returns the `engrave` input plus `{ bearing, peak, name, alt }`.
- `terrainSummit(grid, box)`: highest finite sample inside the box (for rule 3), as `{ lat, lon }`.
- `seedFor(key)`: stable 32-bit hash of a string.

- [ ] **Step 1: Failing tests** on synthetic grids: an asymmetric ridge picks the bearing facing its steep side; a tall narrow cone gets relief raised until not clipped; a grid with a NaN void near the summit shrinks width then returns null when the void stays; `chooseSummit` prefers a view inside the box, then prominence over a higher peak, then wikidata, then ele; `seedFor` stable and distinct for two keys.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** `npm run test:ski` → PASS. **Step 5:** Commit "Choose each resort's summit, bearing and relief".

### Task 6: Ridge job in the worker

**Files:** Modify `src/lib/atlas/browser/worker.mjs`; create `src/lib/atlas/browser/ridgeJob.mjs` (pure planning half); tests `scripts/ski/test/ridge-job.test.mjs`.

**Interfaces:**
- `ridgeTiles(summit, width)` → `tilesFor` list at z12 covering summit ± (width + 1000 m).
- Worker message `{ id, kind: 'ridge', summit, width, seed, bearing?, relief?, box, tiles, scale: 2 }` → `{ id, png: 'data:image/png;base64,…', w, h, name, alt, peakX }` (peakX = summit column as a share of width) or `{ id, error }`. Terrain messages without `kind` keep working unchanged. PNG: `PALETTE.ink` RGB with `ink` as alpha, via `browserPng`.
- Rule 3 (no summit): the message carries `box` and the panel's tiles; the worker builds the panel grid, takes `terrainSummit`, then proceeds.

- [ ] **Step 1: Failing tests:** `ridgeTiles` for a 46°N summit and 6000 m returns 9–16 tiles all at z12 covering the span; a pure `ridgeFromTiles({ summit, width, seed, tiles: Map, scale: 1 })` (the worker's body minus PNG encoding) returns a view with finite relief on a synthetic tile set and null on an all-void set.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** `npm run build && npm run test:ski` → PASS. **Step 5:** Commit "Draw ridge prints in the poster worker".

### Task 7: Band layout and drawing

**Files:** Modify `src/lib/atlas/layout.mjs`, `src/lib/atlas/compose.mjs`, `src/lib/atlas/poster.mjs` (remove `overviewMode`, `overviewScale`, `outlineSvg` and their tests), `scripts/ski/test/{layout,compose,poster}.test.mjs`.

**Interfaces:**
- `layoutPoster({ panels, band })` / `layoutMaps({ panels, band, only })` with `band = { count }` or undefined. Output `band: { x, y, w, h, slots: [{ x, y, w, h }] }` (slots in panel order; 2:1; slot width = content width / count × 1.35, overlapping, centred as a group; total band height ≤ 0.22 × page height; shrinks to 30 % before a map goes below `MIN_MAP_SIDE`). `only` → no band.
- `composePoster({ layout, title, stats, band, panels, fonts })` / `composeMaps(...)`: `band = [{ numeral, png?, name?, alt?, peakX? }]`; draws each png as `<image>` in its slot, the numeral under the slot centre, the "Name 4 478" label above `peakX` (Atlas peak-label style, thin-space thousands); missing png → numeral only.

- [ ] **Step 1: Failing tests:** band slots for counts 1, 2, 5, 9 (2:1, overlap, within content width, height ≤ 0.22 page); nine panels keep every map ≥ `MIN_MAP_SIDE`; `only` → no band; compose with two band entries (one png, one missing) emits one `<image>` and two numerals; label text uses the thin space; poster without band unchanged in structure.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** `npm run test:ski` → PASS. **Step 5:** Commit "Put a ridge band in place of the overview map".

### Task 8: Page wiring

**Files:** Modify `src/lib/atlas/browser/app.mjs`, `src/pages/ski/make.astro` (status row markup if needed); tests `make-app.test.mjs`, `make-page.test.mjs`.

**Interfaces:**
- `planPoster` returns `band: { count: panels.length }` (no overview); a ridge job per panel keyed `ridge:<panel key>`, queued after that panel's pistes settle (done or failed), using `chooseSummit` with the merged peaks; failed pistes → rule 3.
- Retry of a panel's pistes re-queues the ridge only if the ridge used rule 3 and the pistes now succeed.
- "Mountains" status row: waiting / loading / Drawn / "Mountain view unavailable, try again" + Retry (failed prints only). The overview row is gone.
- Downloads: band included in poster and maps-All; `downloadNotes` counts ridges.

- [ ] **Step 1: Failing tests:** `planPoster` with 2 panels → `band.count === 2`, no `overview` key; posterSvg with a ridges Map containing one png emits one `<image>`; `downloadNotes` with a failed ridge → failed note; page test: no "Overview" row markup.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** `npm run build && npm run test:ski` → PASS. **Step 5:** Commit "Draw a mountain for every resort on the poster".

### Task 9: Link from `/ski/`

**Files:** Modify `src/pages/ski.astro`, `scripts/ski/test/page.test.mjs`.

- [ ] **Step 1: Failing test:** `dist/ski/index.html` contains a link to `/ski/make/` with the text "Make one for the resorts you have skied →" inside the colophon; `dist/index.html` header nav still does not link to `/ski/make/`.
- [ ] **Step 2:** `npm run build && node --test scripts/ski/test/page.test.mjs` → FAIL. **Step 3:** Add the link in the colophon nav, styled like its neighbours. **Step 4:** PASS. **Step 5:** Commit "Link the poster tool from the Ski Atlas".

### Task 10: Close out

**Files:** Modify `docs/superpowers/specs/2026-12-20-ski-poster-ridges-design.md` (addendum), `README.md` (Overpass servers, ridge band one line).

- [ ] **Step 1:** `npm run test:ski && npm run ski:build && node scripts/ski/snapshot.mjs check <workspace>/baseline.json && npm run build` → all green.
- [ ] **Step 2:** Controller browser checks (dev server): (a) Zermatt + Verbier + Les Trois Vallées → three prints, Zermatt shows the Matterhorn hand-set view; (b) Niseko alone → one print centred, no clipping; (c) nine Alpine resorts → band legible, maps ≥ minimum; (d) `?endpoints=/no-such-path,https://overpass.kumi.systems/api/interpreter` (local dev hook) → the first fails, the backup draws the pistes; (e) remove a pick mid-load → queue continues; (f) PNG and SVG downloads include the band; phone 375 × 812 no overflow.
- [ ] **Step 3:** Addendum + README. **Step 4:** Commit "Document the ridge band and hardening".
