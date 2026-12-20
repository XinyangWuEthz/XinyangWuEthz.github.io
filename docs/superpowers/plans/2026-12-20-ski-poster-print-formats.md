# Ski poster: print formats — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A visitor picks a paper size and orientation, sees how sharp it will print, and downloads a PDF (or PNG or SVG) laid out for that exact sheet, with mountain prints sharp enough for it.

**Architecture:** A pure paper module turns a size id and orientation into a page (short side 1000 units) and physical millimetres. The layout functions take that page instead of the fixed `PAGE`. The page script sizes every output from the millimetres. A pure one-page PDF writer wraps a JPEG of the rasterised poster. `ridgeWork` gains on-demand sharper prints, cached by scale. Relief shading is not touched.

**Tech Stack:** Astro 5, plain ES modules, node:test, Web Worker + OffscreenCanvas, canvas JPEG encoding, `pdfinfo` (poppler, at `/opt/homebrew/bin/pdfinfo`) for verification only.

**Spec:** `docs/superpowers/specs/2026-12-20-ski-poster-print-formats-design.md` (and, where it does not change them, the poster tool and ridge band specs of 2026-12-20).

## Global Constraints

- Work on branch `ski-poster-print-formats` in `.worktrees/ski-poster-print-formats`. Before Task 1, run `git fetch origin && git rebase origin/main`. Another session has uncommitted edits to `src/lib/atlas/browser/app.mjs`, `ridge.mjs`, `ridgeJob.mjs` and `worker.mjs` in `.worktrees/ski-poster-print-fixes`. Before Task 5, fetch again, and rebase if that work has landed on `origin/main`. Never touch that worktree.
- `src/lib/atlas/**` imports nothing from `node:*`, `fs`, `path`, `pngjs`, `sharp`, `scripts/` or `config.mjs`. Add every new lib file (`paper`, `pdf`) to `FILES` in `scripts/ski/test/lib-boundary.test.mjs`.
- No new runtime dependency. `sharp` (already a devDependency) may be used in tests.
- Default paper is A2 portrait. With it, layout and composed SVG are **byte-identical** to today's output.
- Page units: short side always 1000. A-series pages are exactly `PAGE` (1000 × 1414.2, or 1414.2 × 1000 landscape). Other sizes: long side = `Math.round(10000 * long / short) / 10`.
- PNG/PDF pixels: long side = `Math.round(longMm / 25.4 * 300)`, scaled down to `maxPixels()` (36 MP desktop, 16 MP coarse pointer). dpi = `Math.round(longPx / (longMm / 25.4))`.
- Ridge print scale: smallest whole number in 2..4 giving the slot at least `min(200, fileDpi)` dpi. The preview always uses scale 2.
- Thousands are grouped with a thin space (`\u2009`), as `statsLine` does.
- Copy (verbatim):
  - Sharpness line: `<size label> · <w> × <h> px · <dpi> dpi`, plus ` · may look soft up close` when dpi < 150. For SVG: `<size label> · vector`.
  - Size labels: A sizes `A2 · 42 × 59.4 cm`. Others are their own label, e.g. `50 × 70 cm`, `18 × 24 in`. Landscape swaps the numbers: `A2 · 59.4 × 42 cm`.
  - Portrait hint: "Portrait gives these maps more room."
  - Download status while sharpening: "Sharpening mountains for print…"
  - Download note: "Some mountains are at screen resolution."
  - Phone note (corrected from the spec, since the PDF is a raster too): "On a phone the PNG and PDF are smaller (about 16 megapixels). Download the SVG to print it large."
- File names: `<base>-<sizeId>[-landscape].<ext>`, e.g. `ski-poster-A2.pdf`, `ski-maps-50x70cm-landscape.png`, `ski-map-III-A3.svg`.
- Attribution, palette, fonts and the existing status and download copy are unchanged.

## Review Focus

1. Changing paper or orientation while a download is being prepared: the file uses the size read at the moment of the click. Pinned in Task 6 (the handler builds one `DownloadSpec` before its first await; browser check in Task 7).
2. A PDF on a phone uses the same pixel cap as the PNG and does not exceed it. Pinned in Task 4 (`pngSizeFor` with a 16 MP cap for A1).
3. Removing a pick while its prints are being sharpened: that print is aborted and the download goes ahead with the rest. Pinned in Task 5.
4. Switching size back and forth does not redraw prints already sharpened. Pinned in Task 5.
5. One panel on a landscape A4 sheet still has its band print and map inside the page, with no overlap. Pinned in Task 2 (covered by the grid test; add the explicit case).

---

### Task 1: Paper sizes

**Files:** Create `src/lib/atlas/paper.mjs`, `scripts/ski/test/paper.test.mjs`. Modify `scripts/ski/test/lib-boundary.test.mjs` (FILES).

**Interfaces:**
- Produces:
  - `PAPER_SIZES: { id, group: 'a' | 'cm' | 'in', label, mm: [short, long] }[]`. Ids and millimetres:
    - A4 [210, 297], A3 [297, 420], A2 [420, 594], A1 [594, 841]
    - 30x40cm [300, 400], 40x50cm [400, 500], 50x70cm [500, 700], 60x80cm [600, 800]
    - 11x14in [279.4, 355.6], 16x20in [406.4, 508], 18x24in [457.2, 609.6], 24x36in [609.6, 914.4]
    - Labels: `A4` … `A1`, `30 × 40 cm` …, `11 × 14 in` …
  - `DEFAULT_PAPER = 'A2'`.
  - `pageFor(id, orientation = 'portrait') → { w, h, mm: { w, h }, id, orientation }`. Throws on an unknown id.
  - `sizeLabel(page) → string`, as in Global Constraints.
  - `printDpi(longPx, page) → number`.
  - `sharpnessLine(page, { width, height } | null) → string`. `null` means SVG.
  - `fileSuffix(page) → '-A2' | '-50x70cm-landscape' | …`

- [ ] **Step 1: Failing tests** in `paper.test.mjs`:
  - `pageFor('A2')` deep-equals `{ w: 1000, h: 1414.2, mm: { w: 420, h: 594 }, id: 'A2', orientation: 'portrait' }`.
  - `pageFor('A2', 'landscape')` has `w: 1414.2, h: 1000, mm: { w: 594, h: 420 }`.
  - `pageFor('50x70cm').h === 1400`. `pageFor('18x24in').h === 1333.3`. `pageFor('24x36in', 'landscape').w === 1500`.
  - `pageFor('B5')` throws.
  - `sizeLabel(pageFor('A2'))` is `'A2 · 42 × 59.4 cm'`. Landscape gives `'A2 · 59.4 × 42 cm'`. `sizeLabel(pageFor('18x24in'))` is `'18 × 24 in'`.
  - `printDpi(7016, pageFor('A2')) === 300`.
  - `sharpnessLine(pageFor('A2'), { width: 4961, height: 7016 }) === 'A2 · 42 × 59.4 cm · 4\u2009961 × 7\u2009016 px · 300 dpi'`.
  - `sharpnessLine(pageFor('A1'), { width: 3363, height: 4757 })` ends with `' · 144 dpi · may look soft up close'`.
  - `sharpnessLine(pageFor('A3'), null) === 'A3 · 29.7 × 42 cm · vector'`.
  - `fileSuffix(pageFor('50x70cm', 'landscape')) === '-50x70cm-landscape'`. `fileSuffix(pageFor('A2')) === '-A2'`.
- [ ] **Step 2:** Run `node --test scripts/ski/test/paper.test.mjs`. Expected: FAIL (module missing).
- [ ] **Step 3:** Implement `paper.mjs`. Add `'paper'` to lib-boundary FILES.
- [ ] **Step 4:** Run `npm run test:ski`. Expected: PASS.
- [ ] **Step 5:** Commit "Add the poster's paper sizes".

### Task 2: Layout on any sheet

**Files:** Modify `src/lib/atlas/layout.mjs`, `scripts/ski/test/layout.test.mjs`.

**Interfaces:**
- Consumes: `pageFor` (Task 1), in tests only. Layout takes any `{ w, h }` and ignores the other fields.
- Produces:
  - `layoutPoster({ panels, band, page = PAGE })` and `layoutMaps({ panels, band, only, page = PAGE })`. The result's `page` is `{ w, h }` only, so compose output stays identical.
  - Both results carry `cramped: boolean`: true when the smallest map's long side is below `MIN_MAP_SIDE`.
  - `maxColumns(n, page) = min(n, page.w > page.h ? 4 : 3)`.
  - With `only`: the panel sits on `page`, centred in the content area (below its caption, above its attribution), as large as fits. Page size = `page`.

- [ ] **Step 1: Failing tests:**
  - Grid test over every `PAPER_SIZES` id × both orientations × panel counts 1–9. Panel aspects cycle [1, 0.6, 1.6]. Band `{ count: n }`. Assert:
    - every cell, map, band slot, legend and attribution box lies inside `[0, page.w] × [0, page.h]`
    - no two cells overlap
    - band height ≤ `BAND_MAX_SHARE * page.h`
    - on portrait sheets every map's long side ≥ `MIN_MAP_SIDE` and `cramped === false`
  - Explicit: 9 panels of aspect 1 on `pageFor('A2', 'landscape')` gives `cramped === true`, and some cell row holds 4 maps.
  - Explicit (Review Focus 5): 1 panel of aspect 0.6 on `pageFor('A4', 'landscape')` has its band slot and map inside the page with no overlap between them.
  - `layoutPoster({ panels, band })` deep-equals `layoutPoster({ panels, band, page: pageFor('A2') })` for 1, 3 and 9 panels.
  - Replace the two `only` page-size tests ("sizes the page to that map…", "the poster and all maps keep the A-series page"):
    - `layoutMaps({ panels, band, only: 0, page: pageFor('A3', 'landscape') }).page` deep-equals `{ w: 1414.2, h: 1000 }`.
    - The map is centred horizontally within 0.01.
    - The map fills either the content width or the height available between caption and attribution.
- [ ] **Step 2:** Run `node --test scripts/ski/test/layout.test.mjs`. Expected: FAIL.
- [ ] **Step 3:** Implement. Thread `page` through `gridWith`, `grid`, `arrange` and `layoutBand` (which already takes it). Rewrite `singleMap(p, index, page)`.
- [ ] **Step 4:** Run `npm run test:ski`. Expected: PASS (the compose and make-app tests are unchanged, which proves the default is identical).
- [ ] **Step 5:** Commit "Lay the poster out on any paper size and orientation".

### Task 3: One-page PDF writer

**Files:** Create `src/lib/atlas/pdf.mjs`, `scripts/ski/test/pdf.test.mjs`. Modify lib-boundary FILES.

**Interfaces:**
- Produces: `pdfFromJpeg(jpeg: Uint8Array, { width, height, mm: { w, h } }) → Uint8Array`.
  - PDF 1.4 with objects: Catalog, Pages, Page (MediaBox `[0 0 W H]` with W = `mm.w * 72 / 25.4`, rounded to 2 decimals, likewise H), XObject Image (`/Width width /Height height /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length n`), and a content stream `q W 0 0 H 0 0 cm /Im0 Do Q`.
  - Classic xref table with 10-digit offsets and a trailer with `/Root` and `/Size`. Binary comment line after the header.

- [ ] **Step 1: Failing tests:**
  - With a 1×1 fake byte array: output starts with `%PDF-1.4`.
  - Every xref offset points at the byte where `N 0 obj` starts. Parse the xref table from the output.
  - `startxref` points at `xref`.
  - MediaBox is `[0 0 595.28 841.89]` for A4 portrait, `[0 0 2383.94 1683.78]` for A1 landscape, and `[0 0 1728 2592]` for 24 × 36 in.
  - The image stream bytes equal the input exactly.
  - Real check: make a 40 × 30 JPEG with `sharp`, wrap it as A4, write it to `os.tmpdir()`, and run `pdfinfo`. Expect `Pages: 1` and `Page size: 595.28 x 841.89 pts` (the "(A4)" suffix may follow). Skip the test when `pdfinfo` is not on PATH.
- [ ] **Step 2:** Run `node --test scripts/ski/test/pdf.test.mjs`. Expected: FAIL.
- [ ] **Step 3:** Implement. Build the parts as byte arrays (`TextEncoder` for text, the JPEG as is) and track offsets while concatenating.
- [ ] **Step 4:** Run `npm run test:ski`. Expected: PASS.
- [ ] **Step 5:** Commit "Write a one-page PDF around a JPEG".

### Task 4: Sizing the outputs (pure half of the page script)

**Files:** Modify `src/lib/atlas/browser/app.mjs` (pure half), `src/lib/atlas/browser/raster.mjs`, `scripts/ski/test/make-app.test.mjs`.

**Interfaces:**
- Consumes: `pageFor`, `printDpi` (Task 1). `layoutPoster`/`layoutMaps` with `page`, and `cramped` (Task 2).
- Produces:
  - `posterSvg({ …, page })`: `page` is passed to the layout. Omitted means `PAGE`.
  - `pngSizeFor(svg, maxPixels, page) → { width, height, dpi }`. Without `page`, `PNG_LONG` as today. With `page`, the long side follows Global Constraints and the result is capped by `pngSize`.
  - `physicalSvg(svg, page) → svg` with root `width="<mm.w>mm" height="<mm.h>mm"`. The viewBox is untouched.
  - `layoutFor(plan, { kind, only, page })` → the layout `posterSvg` would use, from the plan's panel sizes alone (no data needed).
  - `ridgeScale(slotW, page, fileDpi) → 2 | 3 | 4`. Use `fileDpi = 300` for SVG.
  - `ridgeScales(plan, layout, fileDpi) → Map<ridgeKey, scale>` over `layout.band.slots` (in panel order). Empty when there is no band.
  - `rasterise(svg, width, height, { type = 'image/png', quality } = {})` → Blob of that type.

- [ ] **Step 1: Failing tests:**
  - `posterSvg` with `page: pageFor('A2')` is byte-identical to `posterSvg` without `page` for the existing three-panel fixture.
  - `posterSvg` with `page: pageFor('A3', 'landscape')` has root viewBox `0 0 1414.2 1000`.
  - `pngSizeFor(svg A2, 36e6, pageFor('A2'))` deep-equals `{ width: 4961, height: 7016, dpi: 300 }`.
  - `pngSizeFor(svg A1, 36e6, pageFor('A1')).dpi` is between 210 and 220.
  - Review Focus 2: `pngSizeFor(svg A1, 16e6, pageFor('A1'))` has `width * height <= 16e6` and dpi < 150.
  - `physicalSvg(svg, pageFor('50x70cm', 'landscape'))` root has `width="700mm" height="500mm"` and its original viewBox.
  - `layoutFor(plan9, { kind: 'poster', page: pageFor('A2', 'landscape') }).cramped === true`. For portrait it is false.
  - `ridgeScale`: one slot 546 units on A2 at 300 dpi gives 3. The same slot on A1 at 215 dpi gives 4. A slot 130 units on A4 gives 2. Any slot when `fileDpi` is 100 gives 2.
  - `rasterise`'s `type` option needs a real canvas. Task 7's PDF and PNG downloads check it.
- [ ] **Step 2:** Run `node --test scripts/ski/test/make-app.test.mjs`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm run test:ski`. Expected: PASS.
- [ ] **Step 5:** Commit "Size the poster's files from the paper".

### Task 5: Sharper mountain prints on demand

**Files:** Modify `src/lib/atlas/browser/app.mjs` (`ridgeWork`), `scripts/ski/test/make-app.test.mjs`. Re-run the Global Constraints fetch first.

**Interfaces:**
- Consumes: `ridgeScales` (Task 4).
- Produces:
  - `ridgeWork(...).sharp(scales: Map<ridgeKey, number>, { signal } = {}) → Promise<{ prints: Map<ridgeKey, print>, fellBack: boolean }>`.
    - Starts from `prints()` (data URLs). For each key whose job is `ok` and whose wanted scale is above 2, it uses the cached print at that scale, or draws one.
    - A draw reuses the job's stored `choice` and `summit`: `draw` now saves `summit` on the job. It sends the same `ridge` worker message with `scale` set.
    - Draws run one at a time and never overlap `pump`'s draws: share one lock, a promise chain, around `run`.
    - A failed draw keeps the scale-2 print and sets `fellBack: true`.
    - A key whose panel is removed meanwhile (sync drops its job) is aborted and left out of `prints`.
  - The sharp cache is keyed `` `${ridgeKey}@${scale}` ``. It is cleared for a key when that key's print is replaced or dropped (redraw, requeue, `sync` removal).
  - `SHARP_NOTE = 'Some mountains are at screen resolution.'`

- [ ] **Step 1: Failing tests** (use the fake `run`/`fetchTiles` harness of the existing `ridgeWork` tests):
  - `sharp(new Map([[k, 3]]))` sends one `ridge` message with `scale: 3` and the same `summit` and `seed` as the first draw. The result's print for `k` is the new PNG.
  - Review Focus 4: calling `sharp` with scale 3, then 4, then 3 again makes exactly two worker calls.
  - Scale 2 requested: no worker call, the existing print is returned.
  - The worker rejects at scale 4: result has the scale-2 print and `fellBack: true`.
  - Review Focus 3: the panel is removed (plan changes, `sync()`) while its sharp draw is in flight. `cancel` is called, the promise resolves, and `prints` lacks that key.
  - A `pump` draw queued while `sharp` runs starts only after the sharp draw ends (record call order).
- [ ] **Step 2:** Run `node --test scripts/ski/test/make-app.test.mjs`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm run test:ski`. Expected: PASS.
- [ ] **Step 5:** Commit "Engrave sharper mountain prints for large paper".

### Task 6: Paper controls, preview and downloads

**Files:** Modify `src/components/ski/make/Downloads.astro`, `src/pages/ski/make.astro` (the `.sheet` aspect), `src/lib/atlas/browser/app.mjs` (`start`), `scripts/ski/test/make-page.test.mjs`, `scripts/ski/test/make-app.test.mjs`.

**Interfaces:**
- Consumes: Tasks 1–5.
- Markup (ids pinned by `make-page.test.mjs`):
  - `<select id="paper">` with `<optgroup label="A sizes">`, `"Centimetres"` and `"Inches"`. Options from `PAPER_SIZES`, written out in the Astro frontmatter. `A2` is selected.
  - Radios `name="orientation"`, values `portrait` (checked) and `landscape`.
  - `name="dl-format"` radios become `pdf` (checked), `png` and `svg`, in that order.
  - `<p id="sharpness" class="small" aria-live="polite">` under the button.
  - `<p id="cramped-note" class="small" hidden>Portrait gives these maps more room.</p>` under the orientation radios.
  - Phone note text as in Global Constraints.
- `start()`:
  - `currentPage()` = `pageFor(paper.value, checked orientation)`.
  - The preview recomposes with it. `.sheet` takes `aspect-ratio: var(--sheet-ratio, 1000 / 1414.2)`, and the script sets `--sheet-ratio` to `page.w / page.h`.
  - `renderDownloads()` sets the sharpness line: for svg `sharpnessLine(page, null)`, otherwise `sharpnessLine(page, pngSizeFor(previewSvg…, maxPixels(), page))`. Computing it from page size and pixel cap alone, without composing, is fine and preferred. It also shows `cramped-note` when `layoutFor(...).cramped` and the format is not a single map.
  - The font note shows for svg only.
  - Download handler: build a pure `DownloadSpec { kind, format, page, only }` before the first `await`, and never read the controls again (Review Focus 1).
    - Then: when `format !== 'svg'`, compute `{ width, height, dpi }`; otherwise use dpi 300.
    - If `kind` has a band, call `.sharp(ridgeScales(...), …)` on the page's existing `ridgeWork` instance with the note "Sharpening mountains for print…" and pass its prints as `ridges` to `posterSvg`.
    - Output by format:
      - svg: `physicalSvg(svg, page)`.
      - png: `rasterise(sizedSvg(...), width, height)`.
      - pdf: `pdfFromJpeg(new Uint8Array(await (await rasterise(sizedSvg(...), width, height, { type: 'image/jpeg', quality: 0.92 })).arrayBuffer()), { width, height, mm: page.mm })`.
    - Name: `base + fileSuffix(page) + ext`. Notes: `downloadNotes(...)` plus `SHARP_NOTE` when `fellBack`.
  - Export a pure `downloadSpec(read: () => { kind, format, paper, orientation, panelKey }, plan) → DownloadSpec` so the snapshot is testable.

- [ ] **Step 1: Failing tests:**
  - `make-page.test.mjs` (built HTML): the `paper` select has 12 options in 3 optgroups with A2 selected. The orientation radios are present with portrait checked. The format radios are in the order pdf, png, svg with pdf checked. `#sharpness` exists with `aria-live`. The cramped note copy is verbatim. The phone note copy is verbatim.
  - `make-app.test.mjs`: `downloadSpec` with a `read` that returns 50x70cm landscape, maps, panel key of panel II gives `{ kind: 'maps', format, page: pageFor('50x70cm', 'landscape'), only: 1 }`. `read` is called exactly once.
- [ ] **Step 2:** Run `npm run build && node --test scripts/ski/test/make-page.test.mjs scripts/ski/test/make-app.test.mjs`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm run build && npm run test:ski`. Expected: PASS.
- [ ] **Step 5:** Commit "Choose paper and orientation and download a PDF".

### Task 7: Close out

**Files:** Modify `README.md` (Ski Poster Tool section), `docs/superpowers/specs/2026-12-20-ski-poster-print-formats-design.md` (an "Addendum" for anything that changed while building, including the phone-note correction).

- [ ] **Step 1:** Run `npm run test:ski && npm run build`. Expected: all pass and the build succeeds.
- [ ] **Step 2: Browser checks** on the dev server. Pick Zermatt, Verbier and Les Trois Vallées, then:
  - (a) Default A2 portrait: the preview looks as before, and the sharpness line reads `A2 · 42 × 59.4 cm · 4 961 × 7 016 px · 300 dpi`.
  - (b) 50 × 70 landscape: the preview sheet turns landscape. Download the PDF and run `pdfinfo` on it. Expect `Pages: 1` and `Page size: 1984.25 x 1417.32 pts`. Open it and check text, mountains and maps.
  - (c) Add six more resorts on A2 landscape: the portrait hint shows.
  - (d) Download a PNG at A1 and confirm its pixel size matches the line.
  - (e) Download an SVG at A3 and confirm its root has `width="297mm" height="420mm"`.
  - (f) Change the paper right after pressing Download: the file name and size are the ones that were chosen at the click.
  - (g) Phone viewport (`resize_window` mobile, reload): the line shows the lower dpi and the phone note shows.
  - Take screenshots of (a), (b) and (c).
- [ ] **Step 3:** Update the README section: paper sizes, the formats, PDF as default, and the 36/16 MP caps. Add the addendum to the spec.
- [ ] **Step 4:** Commit "Document the poster's paper sizes and PDF".
