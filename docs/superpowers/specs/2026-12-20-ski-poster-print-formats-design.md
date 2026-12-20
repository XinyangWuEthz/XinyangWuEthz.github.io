# Ski poster: print product roadmap and print formats — design

Date: 2026-12-20. Follows `2026-12-20-ski-poster-tool-design.md` and `2026-12-20-ski-poster-ridges-design.md`
(both merged, PR #6 and PR #7, live at `/ski/make/`). Those specs stay binding except where this one changes them.

## Intent

The owner wants the poster tool to become a real product for friends and strangers, not a demo. What they do
with it: **print it and hang it on a wall.** The site only offers the download. People print it themselves.

Success means a stranger goes from opening the page to carrying a file to a print shop without getting stuck or
guessing, and the print looks good on the wall. What comes off the printer counts. How it looks on screen
matters less.

## Roadmap (owner's order)

0. Ridge band. Done (PR #7).
1. **Print formats.** This document.
2. Look and personal touches: colour themes, a subtitle or season line, a share link that reopens the same
   poster. Designed separately.
3. A single-resort hero poster: one mountain and one map filling the sheet. Designed separately.

Later, not planned: visitors' own GPS tracks (GPX/FIT drawn in the browser).

## Goals (print formats)

1. **Paper sizes.** The visitor picks a paper size and portrait or landscape. The poster is laid out for that
   sheet's exact proportions.
2. **PDF download.** A PDF whose page is the chosen physical size and opens correctly at any print shop, with no
   fonts to install.
3. **Print-sharpness line.** Before downloading, the page states what the file will be at that size, e.g.
   "A2 · 4 961 × 7 016 px · 300 dpi".
4. **Sharp mountains at large sizes.** The mountain prints are engraved at a resolution that suits the chosen
   size (at least 200 dpi).
5. **Sized SVG.** The SVG opens in Illustrator or Inkscape at the chosen physical size.

## Non-goals

- Ordering prints, payment, accounts, any server-side code (owner's choice: download only).
- Colour themes, subtitle, share link, hero poster (pieces 2 and 3).
- Bleed and crop marks, CMYK, vector PDF. The poster has a paper-coloured margin on every side, so trimming
  never cuts content. Bleed comes back with dark themes in piece 2.
- Remembering the chosen size between visits (piece 2's share link covers it).

## Anti-goals

- A file that prints at the wrong size, squashed, or with missing text.
- A "300 dpi" line when parts of the print will look soft. The line must not overpromise.
- A download that freezes or crashes a phone's tab.

## Evidence (2026-12-20, from the code on `origin/main`)

- `PAGE` is fixed at 1000 × 1414.2 units (√2). Every layout function reads it directly. `layoutBand` already
  takes `page`.
- PNG long side is `PNG_LONG` = 7016 px (A2 at 300 dpi), capped at 36 MP on desktop and 16 MP on phones
  (`maxPixels`). At 36 MP, A1 reaches about 215 dpi.
- Contours, pistes, lifts and text are vector. In the PNG and PDF they are drawn at the file's dpi.
- Relief shading is a 0.5 px-per-unit image (`hillshade` averages 2 × 2 cells) drawn at `shadeOpacity` 0.06 under
  a feathered edge, so it is a very faint tone. At large sizes it is as low as 17–75 dpi, but a 6 % tone has no
  edges to look soft, and the vector contours carry the relief. The source terrain (`MAX_ZOOM` 12, about 26 m per
  pixel) could not add much detail anyway. **Decision: no shading boost** (see Approaches).
- Ridge prints are engraved at `scale: 2` (1520 × 760 px). `BAND_MAX_SHARE` caps a lone print at about 546 units
  (about 230 mm on A2, roughly 170 dpi). Scale 4 reaches at least 200 dpi in every slot at every listed size.

## Design

### Paper sizes (pure, `src/lib/atlas/paper.mjs`)

- A list of sizes, each with an id, label and short × long side in millimetres:
  - A4 210 × 297, A3 297 × 420, A2 420 × 594, A1 594 × 841
  - 30 × 40 cm, 40 × 50 cm, 50 × 70 cm, 60 × 80 cm
  - 11 × 14 in, 16 × 20 in, 18 × 24 in, 24 × 36 in
- `pageFor(sizeId, orientation)` returns `{ w, h, mm: { w, h } }`. The short side is always 1000 units, so type,
  margins and line weights keep their current proportion to the sheet. The long side is 1000 × long/short.
  Portrait: w = 1000. Landscape: h = 1000.
- Default: A2 portrait. It gives the same page as today (1000 × 1414.2), so current output does not change.

### Layout on any page (`layout.mjs`)

- `layoutPoster` and `layoutMaps` take `page`. Every `PAGE` read becomes `page`. `PAGE` stays as the A2 portrait
  default for callers that pass nothing, so the Atlas build and existing tests keep working.
- The column limit follows the page: `maxColumns = min(n, landscape ? 4 : 3)`. With nine panels on a landscape
  sheet that means three rows of three or a 4-4-1 arrangement. The existing "smallest map is largest" rule picks.
- The band cap (`BAND_MAX_SHARE` of the page height) stays. On landscape sheets the band shrinks before the maps do,
  as it already does.
- **Many maps on a landscape sheet.** Nine panels on a landscape page cannot all reach `MIN_MAP_SIDE`: about
  140 units at best (checked by simulation for ratios 1.27–1.5). The layout keeps the largest arrangement it can.
  When the smallest map falls below `MIN_MAP_SIDE`, the page shows under the orientation control: "Portrait
  gives these maps more room." Nothing is blocked. (My call: a warning, not a limit.)
- **A single map** (`only`) is drawn on the chosen sheet in the chosen orientation, centred and as large as fits.
  This replaces the content-fitted page from commit `8d8764d` (my call: for printing, a fixed sheet with paper
  around the map is what a frame needs).

### Output resolution

- `pngSizeFor(svg, size)`: the PNG long side is the sheet's long side at 300 dpi, scaled down to `maxPixels()`. The
  resulting dpi is `px / (mm / 25.4)`.
- **Ridge prints.** The engraving scale for a panel is the smallest whole number from 2 to 4 that gives the
  print's slot at least 200 dpi at the chosen size. The preview keeps scale 2. A download at a larger size draws
  the prints it needs at the higher scale first. They are cached by ridge key and scale, so changing size
  back and forth does not redraw. Status: "Sharpening mountains for print…" while that runs.
- These jobs run in the existing ridge worker, one at a time, with the existing timeouts and Retry. A print that
  fails at the higher scale falls back to its scale-2 print, and the download note says "Some mountains are at
  screen resolution."
- Relief shading is unchanged (see Evidence).

### Downloads

- Controls: **Paper** select (the list above, grouped "A sizes", "Centimetres", "Inches"), and **Portrait /
  Landscape** radio. Format radio becomes **PDF / PNG / SVG**, with PDF the default.
- Under the button: the sharpness line, updated live: "A2 · 42 × 59.4 cm · 4 961 × 7 016 px · 300 dpi". On a phone
  or at A1 the px and dpi are lower, and below 150 dpi the line adds "may look soft up close". The dpi is the
  file's, which is what text, lines and contours are drawn at. Mountains are held to at least 200 dpi (or the
  file's dpi if lower), and the faint shading tone does not count, so the line does not overpromise.
  For SVG the line gives only the size ("A2 · 42 × 59.4 cm · vector").
- **PDF** (pure writer, `src/lib/atlas/pdf.mjs`, no dependency). The composed SVG is rasterised as for PNG, encoded
  as JPEG (quality 0.92) in the browser, and wrapped in a one-page PDF. The page's MediaBox is the sheet in points
  (mm × 72 / 25.4) and the image fills it (`/DCTDecode`). The writer is about 60 lines and its byte offsets are
  pinned by tests. My call: smaller and more predictable than pdf-lib for one image on one page. If it misbehaves
  in a real viewer, switch to pdf-lib loaded only on PDF download.
- **SVG**: the root gets `width="420mm" height="594mm"` (the sheet), keeping its viewBox.
- **PNG**: unchanged apart from the size. The file name carries the size, e.g. `ski-poster-A2.png`.
- The SVG font note shows only for SVG. The phone note ("smaller on a phone") stays and points to PDF/SVG for
  large prints.

### Preview

- The on-page sheet takes the chosen page's proportions and orientation. The layout is re-planned on change
  (pure and fast). Prints and maps already drawn are reused.

### Edge cases (each pinned by a test)

- Every size × both orientations × 1–9 panels: every box inside the page, no cell overlaps, the band within its
  cap. Every map is at least `MIN_MAP_SIDE` on every portrait sheet. On landscape, when one falls below it, the
  plan reports `cramped: true` (which drives the portrait hint).
- A2 portrait with no `page` gives byte-identical layout and SVG output to today.
- PDF: valid header, xref offsets match the bytes, MediaBox correct for A4, A1 and 24 × 36 in.
- dpi line for desktop A2 (300), desktop A1 (about 215), phone A2 (about 200), phone A1 (below 150, with the soft
  warning).
- Changing size while a download is being prepared: the download uses the size at the moment Download was
  pressed, and later changes do not corrupt it.

## Approaches considered (PDF)

1. **Raster PDF (chosen by the owner).** The high-resolution poster image placed in a PDF at physical size. Print
   shops open it without font problems. Pixels are visible only far beyond viewing distance.
2. **Vector PDF via svg2pdf.js.** Sharp text and lines at any size, but terrain and mountains are raster anyway, and
   the converter's partial support for masks and filters risks a PDF with missing parts.
3. **No PDF, better PNG/SVG only.** Least work, but leaves the SVG-at-the-print-shop font problem unsolved.

## Approaches considered (relief shading at large sizes)

1. **Leave it (chosen, my call).** It is a 6 % tone, the contours carry the relief, and the source data is close
   to the current density anyway.
2. Drop the 2 × 2 averaging for downloads. No new tiles, doubles the density. Changes the Atlas's shared look, so
   it is not worth it for a tone nobody can see.
3. Re-render with z13–z14 tiles. 4–16× the tiles for a barely visible gain, and a risk on phones.

## Left to the builder

- Exact labels and grouping in the Paper select, and where the orientation control sits.
- JPEG encoding path (canvas `toBlob('image/jpeg')` on the main thread is fine).

## Addendum (built 2026-12-20)

- Phone note: it says "On a phone the PNG and PDF are smaller (about 16 megapixels). Download the SVG to print it
  large." The PDF is rasterised too, so it has the same pixel cap as the PNG.
- `ridgeScales` takes the page: `ridgeScales(plan, layout, page, fileDpi)`.
- Nine square panels on A2 landscape keep three columns (the existing rule picks 3 × 3 there). Four columns win
  for narrower panels, e.g. eight 0.6 panels give 4 + 4.
- The download snapshots its kind, format, sheet and map at the click. It finds the chosen map again by key after
  sharpening. If that map was removed meanwhile, the download ends with the existing "could not be made" note.
- Browser check: real Alpine resorts fit at 200 units or more even with eight or nine panels on 11 × 14 in landscape, so
  the portrait hint is rare in practice. Its logic is pinned by unit tests.
