# Ski poster: your own tracks, a phone size, JPG

The ski poster tool (`/ski/make/`) draws piste maps of up to nine resorts. People print the poster and hang it on a
wall, or now also share it. The site only offers downloads. This round has one main feature and five small ones.
Colour themes and a share link move to the next round.

## Intent

The poster today shows the resorts. The main feature is a poster of **your** season. A visitor exports their days
from a watch or Strava, drops the files on the page, and gets a poster of the resorts they skied, with their own runs
on the maps and a line of numbers under each resort: days, distance, vertical. The homepage Ski Atlas does this for
the site owner's own Garmin data; the tool now does it for anyone, in their browser.

The small features fix things the owner hit while testing:

- **PNG files are 40–55 MB** at A2 with no gain in print quality. The paper grain is random noise that lossless PNG
  cannot compress. Measured on the same A2 poster (4961 × 7016 px): PNG 54.6 MB, JPG 0.92 6.2 MB.
- **There is no size for social media.** People want to post the poster as a phone-screen image.
- **Nothing says how big a file will be** before it downloads.
- **The "Maps" choice in Downloads does not change the preview.** The preview always shows the full poster.
- **The resort box is empty until you type.** Someone who does not know what to search for has no starting point.

## Goals

1. Drop GPX and FIT files (and `.gpx.gz` / `.fit.gz`, which is how Strava exports them) onto the page, many at once,
   or pick them with a file dialog. Files are read in the browser and never uploaded.
2. Each day is matched to a resort in the resort index; matched resorts are added to the poster automatically.
3. A map with tracks draws its pistes in pencil grey and your runs over them in the Atlas blue ink, with the lifts you
   rode as a black dotted line (option B, chosen from mockups).
4. A resort with tracks gets one line of numbers under its name: days, km skied, metres of descent.
5. JPG replaces PNG as a download format.
6. A phone size, 1080 × 1920 px, joins the paper list.
7. The format choice shows an approximate file size for each format.
8. The preview shows what the download will contain: the full poster, the maps only, or one map.
9. Focusing the empty resort box lists the largest resorts, so a visitor can click one without typing.

## Non-goals

- Connecting to Strava, Garmin or any other account. That needs a server to hold an API secret; the site stays
  static on GitHub Pages.
- Reading zip archives (a Strava bulk export is a zip). Visitors unzip it and drop the files or the folder.
- TCX and other formats. Watches and Strava export GPX or FIT.
- Remembering tracks across a page reload.
- Colour themes and a share link (next round).
- Changing the poster-wide statistics row or the default title when tracks are present.
- Ordering prints or any payment.

## Anti-goals

- **No track data leaves the browser.** The page's privacy line ("Your choices stay in this browser. The map data
  servers see which areas are drawn.") must stay true. Map data requests use resort boxes, as today, never track
  points.
- **No lodging on the poster.** Every day's start and end are trimmed before drawing, up to the first point 300 m
  (`TRIM_M`) away in a straight line (`leaveEnds`). The Atlas's `trimEnds` measures along the track, and a watch left
  on indoors wanders enough to use up those 300 m.
- **No file is silently dropped.** A file that cannot be read, is not a ski activity, or matches no resort is listed
  with the reason.
- **No regression for visitors without tracks.** A poster with no files dropped is byte-identical to today's for the
  same picks, paper and format (except that PNG is now JPG).

## Constraints

- Astro 5 static site; everything runs client-side. Tests are `node --test` (`npm run test:ski`); page tests need
  `npm run build` first.
- `src/lib/atlas/**` is the pure library: it may not import `node:*`, `fs`, `path`, `pngjs`, `sharp`, `scripts/` or
  `config.mjs`, and every new lib file is added to `FILES` in `scripts/ski/test/lib-boundary.test.mjs`. Browser-only
  code lives in `src/lib/atlas/browser/`.
- FIT files are read with `fit-file-parser` (decided: approach A below), already a dependency and used by
  `scripts/ski/fit.mjs` for the Atlas. It is loaded with a dynamic `import()` only when a FIT file is dropped, so the
  page's first load does not grow.
- Up to nine resorts on a poster (`MAX_PICKS`), as today.
- Page units: the short side is always 1000.
- Raw personal GPS data (`data-raw/`) is never staged, printed or committed. Tests use synthetic tracks (written as
  GPX strings, or FIT files built with `fit-file-parser`'s encoder).

## Approaches

### Reading FIT files

- **A. `fit-file-parser`, loaded on demand (chosen).** Already reads the owner's Garmin files for the Atlas, so it is
  proven on real watch data and handles compressed timestamps, developer fields and per-brand differences. It is
  large (roughly 100–200 KB compressed with its `buffer` polyfill) but is fetched only when a FIT file is dropped.
- **B. A small FIT reader of our own** (~200 lines: records' position, altitude, time and the session totals). Almost
  no download, but every FIT variant it does not handle is a stranger whose watch "doesn't work". Rejected: a failed
  read costs more than the download.

GPX needs no library: it is XML with `trkpt lat lon`, `ele` and `time`.

### Drawing tracks with pistes

Three mockups on a real Zermatt panel: (A) pistes in colour with a haloed ink track on top, (B) pistes in pencil grey
with the track in Atlas blue, (C) no pistes, track only. **B chosen**: it keeps the resort legible as a base map, and
the track is clearly the subject. A was busy and the track competed with black pistes; C loses how big the resort is
and where you didn't go.

### PNG size

Options measured: PNG without the grain (16.8 MB, still large, and the grain is part of the look), 256-colour PNG
(banding in the hillshade and engraving), WebP (3.6 MB but many print shops refuse it), **JPG 0.92 (chosen, 6.2 MB)**.
The PDF already embeds a 0.92 JPEG, and its engraving and text were checked crisp at 1:1.

## Design

### 1. Dropping files

- A drop area sits under the resort search in the picker: "Add your days: drop GPX or FIT files here, or choose
  files". It also accepts a dropped folder (walk it with `webkitGetAsEntry`), and a `<input type="file" multiple
  accept=".gpx,.fit,.gz">`.
- `.gz` files are unpacked with `DecompressionStream('gzip')`, then read by their inner extension.
- Each file becomes zero or more **days**: `{ file, date, points: [{lon, lat, alt, t}], totals? }`. A GPX with
  several tracks on different dates becomes several days; a FIT activity is one day. `totals` is the FIT session's
  `total_distance` / `total_descent` for alpine skiing sessions (the same rule as `skiTotals` in
  `scripts/ski/fit.mjs`); GPX days have none.
- A FIT file whose sessions are all a sport other than alpine skiing or snowboarding is skipped as "not a ski day".
- A GPX file is a ski day only if (my call, so a summer hike inside a resort box is not drawn): its `<type>` (Strava
  writes one), when present, names skiing or snowboarding (each track of a file by its own type); and, with or without a type, `splitRunsLifts` finds at
  least one lift segment and runs with at least `MIN_RUN_DROP_M` of drop. Otherwise "not a ski day".
- In a dropped folder, files that are not `.gpx`, `.fit`, `.gpx.gz` or `.fit.gz` are ignored, with one summary row
  ("212 other files ignored") instead of a row each (my call).
- A day's date is its local date at the resort, from the first point's time and an offset of longitude / 15 hours,
  rounded (my call: the Atlas uses Europe/Zurich, which would put many North American and Japanese days on the wrong
  date). Good enough for counting days; no timezone database.
- The pure mapping from parsed FIT data to points and totals moves into the library so the Atlas build and the tool
  share it; `scripts/ski/fit.mjs` keeps only the file reading.
- Reading many files must not freeze the page: files are read one at a time with the page updating between them (or
  in the existing worker, the builder's call).
- A day whose time span mostly overlaps one already read (the same file twice, or GPX and FIT of one day) is left out as
  "already added", so nothing is counted twice.
- A status list under the drop area shows each file once read: its resort and date, or why it was left out ("could
  not read", "not a ski day", "no resort found"). Each matched day has a remove button; a "clear all" removes every
  file's days.

### 2. Matching days to resorts

- A day is matched against the resort index (`resorts.json`, 3807 resorts, each with `box` [w, s, e, n]) using its
  trimmed points.
- The index is full of nested boxes (Val Gardena inside Dolomiti Superski), and the boxes are padded, so neighbours
  overlap too. A day must go to the resort skied, not the umbrella. Rule, checked against the real index on 29 known
  spots while planning (the first draft's "smallest box holding 80 %" files a Jakobshorn day under Schatzalp, 8 km of
  piste, so it was dropped):
  1. Score of a resort for a day = km from the day's median point to the resort's `at`, plus 0.04 × √(box area in
     km²). Lower is better. The second term keeps umbrellas from winning by a hair.
  2. Among boxes holding at least 80 % of the day's trimmed points, the best score wins.
  3. If no box does, cover the day greedily: the box holding the most points not yet covered (within 10 % of that
     count, the best score), repeated until 80 % is covered or three resorts are taken. A box must add at least 10 %
     of the day's points, so a drive home past other ski areas adds nothing.
- No rule is right every time, so a day's row lets the visitor change the resort when other boxes also hold the day.
- A day with no point inside any box is "no resort found".
- Matched resorts are added as picks, in order of first date, unless already picked. Picks the visitor added by hand
  stay. If the season has more than nine resorts, the nine with the most days are on the poster and the rest are
  listed as "not on the poster: up to nine resorts".
- Removing a resort chip removes it from the poster but keeps its days in the file list, so it can come back if the
  visitor adds the resort again. Removing a file's last day for an automatically added resort removes that resort.

### 3. Drawing a map with tracks

- Tracks attach to panels by resort: a panel draws every day matched to any of its entries, projected with the
  panel's projection.
- Track points outside the panel's frame are dropped before drawing, not only hidden: a watch left running on the drive
  home would otherwise leave the lodging in the SVG file.
- Each day: `leaveEnds`, then `splitRunsLifts` (runs and lifts by climb rate, breaks on GPS gaps, as the Atlas).
- On a panel with tracks, every piste set is drawn in pencil grey (`#C4C3BC` in the mockup; `PALETTE.pencil` is the
  likely constant) at a thin width; the resort's own lifts stay the light grey dotted line. Over them: your runs in
  `PALETTE.klein` through the existing ink filter, and the lifts you rode as a black (`PALETTE.ink`) dotted line.
  Panels without tracks draw exactly as today.
- Run opacity: a single day reads as strongly as mockup B (about 0.9); a season of many days on the same pistes must
  not fill into a solid blob, so opacity falls as days add up, with overlaps building density as in the Atlas. The
  curve is the builder's call within those two ends.
- Legend: when any panel has tracks, the legend adds "Your runs" and "Your lifts"; when every panel has tracks, the
  four piste colour entries are replaced by one grey "Pistes" entry.
- Track lines go into the panel's lines SVG, so the memo key of a panel must change when its days change.

### 4. The numbers line

- A panel with tracks appends its numbers to the country line under the resort name, in the same small caps:
  `SWITZERLAND · 4 DAYS · 86 KM · 14 200 M`. "1 DAY" in the singular. Thousands use the thin-space grouping already
  used on the poster.
- Days: distinct dates among the panel's days.
- Distance and descent: the sum of each FIT day's session totals; for a GPX day, the length of its runs and the sum of
  each run's drop (start altitude minus end altitude, never negative), computed before trimming
  from the points inside the panel's frame, so a drive home is not counted as skied.
- A day matched to resorts on two different panels (rare: overlapping resorts share a panel) counts as a day on each,
  and its distance and descent are split: each panel gets the run length and drop of the runs drawn on it, computed as
  for GPX, even for a FIT day (my call: the poster never counts the same kilometre twice).
- FIT totals count alpine skiing and snowboarding sessions in the tool. The shared mapping takes the list of sports;
  the Atlas build keeps passing alpine skiing only, so the homepage numbers do not change (my call). km to one decimal
  below 100, whole above; metres rounded to the nearest 100.
- If the line does not fit the cell, it shrinks the way the country line does today (`fit`), then drops the country.

### 5. JPG instead of PNG

- Formats become PDF (default), JPG, SVG. JPG is the same pixels the PNG had (300 dpi on the paper, capped by
  `maxPixels()`), encoded with `rasterise(svg, w, h, { type: 'image/jpeg', quality: 0.92 })`, file name `.jpg`.
- PNG is removed, not hidden.

### 6. The phone size

- A new last group in the paper list, "Screen", with one entry: "Phone · 1080 × 1920".
- Page: 1000 × 1777.8 units (9:16). It is a pixel size, not a paper size: no mm, no dpi.
- With Phone chosen: formats are JPG (default) and SVG; PDF is disabled and hidden; the orientation radios are hidden
  (portrait only); the sharpness line reads `Phone · 1080 × 1920 px`; the JPG is exactly 1080 × 1920; the SVG's root
  width and height are `1080` and `1920` (no mm); the file suffix is `-phone`.
- Mountain engraving uses scale 2, as the preview does (1080 px wide needs no sharpening pass).
- Layout, the band and every map follow the existing any-page layout; nothing special is drawn for phones.
- If PDF was selected when Phone is picked, the selection moves to JPG; picking a paper size again keeps whatever
  format is selected (JPG or SVG).

### 7. File sizes

- Each format label shows an approximate size, e.g. `PDF · about 6 MB`, `JPG · about 6 MB`, `SVG · about 10 MB`,
  updated when the paper, maps or picks change.
- SVG: the length of the SVG the download would write (the preview already composes one; fonts embedded).
- PDF and JPG: pixels × a bytes-per-pixel constant measured on real posters (about 0.18 B/px at 0.92 with the grain),
  rounded to whole MB, "under 1 MB" below that. It is a hint, not a promise.

### 8. The preview follows the Maps choice

- The preview composes what `downloadSpec` describes: kind (poster or maps), `only` (one map) and page. Changing the
  Maps select or the poster/maps choice redraws the preview.

### 9. Suggestions in the empty resort box

- Focusing the empty search box opens the results list with the 12 resorts with the most piste km (sum of `km`), under
  a heading "Large resorts". Typing replaces them with search results as today; clearing the box shows them again.
- Keyboard and screen reader behaviour is the same as the search results (same listbox).

## Left to the builder

- The run-opacity curve (within the ends above), the exact grey and width of pistes under tracks.
- Whether files are parsed on the main thread with yields or in the worker.
- The bytes-per-pixel constant, measured on two or three real posters.
- The drop area's copy and styling, in the page's existing type and colours.
- How the file status list is laid out, within: one row per file, reason shown for every file left out.
