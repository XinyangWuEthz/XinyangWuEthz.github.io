# Ski poster tool: design

Date: 2026-12-20. Status: reviewed by a builder check; awaiting approval.
Builds on: `docs/superpowers/specs/2026-12-19-ski-atlas-design.md` (the Ski Atlas at `/ski/`).

## Intent

The Ski Atlas draws my own GPS tracks on contour maps in a particular style: paper, pencil-grey contours,
faint hillshade, Klein-blue ink, small red resort dots, Plex labels, Fondamento numerals. People who see it
should be able to make the same kind of picture for themselves without sending me anything.

Asking strangers to export GPS files is too much friction for a first try, so the first version needs no
personal data at all: a visitor picks the resorts they have skied, and the tool draws those resorts' pistes
and lifts from OpenStreetMap in the Atlas style, laid out as an atlas poster they can download. A later
version lets them drop in their own GPX/FIT files (or a Strava/Garmin export zip) and lays their tracks over
the pistes, darker where they repeat, as on my page.

## Goals

- A tool page on this site where a visitor searches resorts by name, picks up to nine, and gets an atlas
  poster in the Ski Atlas style within seconds per resort.
- Two downloads: the **poster** (title, statistics, overview, every resort panel, legend, attribution, as one
  image) and **maps only** (no title, statistics or legend; the whole set or any single panel).
- Formats: SVG (scales to any print size) and PNG (high resolution for printing).
- Everything runs in the visitor's browser. No server of mine, no accounts.
- The drawing code is shared with the Ski Atlas build, so one style lives in one place.

## Non-goals (this version)

- The visitor's own GPS tracks (phase 2; the design must leave room for it, see "Phase 2").
- Strava or Garmin account connection.
- A 4:5 social-media layout. The poster is portrait at the A-series ratio; a phone layout may come later.
- Cross-country, ski touring or sledging runs. Downhill pistes and lifts only.
- Editing the map (moving labels, recolouring).

## Anti-goals (would make it a failure even if it works)

- Looking like a generic web-map or a Strava export: no basemap tiles, no roads, no UI chrome in the image.
- Losing the Atlas look: the poster must be recognisably the same hand as `/ski/`.
- Sending visitor data anywhere beyond the public data servers the map is drawn from.
- Changing the existing Ski Atlas output while refactoring.

## Constraints

- Static site on GitHub Pages (Astro 5, Tailwind 3). No server code, no secrets.
- Same repository as the site (decided). Shared code in `src/lib/atlas/`; the tool page in its own folder.
- Data licence: OpenStreetMap and OpenSkiMap data are ODbL. The poster and the page credit
  "© OpenStreetMap contributors, OpenSkiMap" and the terrain source (as `/ski/` does).
- Public servers used from the browser, all checked to allow cross-origin requests from this site:
  - terrain tiles `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png`
  - Overpass `https://overpass-api.de/api/interpreter` (rate-limited, sometimes overloaded: a check on
    2026-12-20 returned HTTP 502 once)
  - OpenSkiMap `https://tiles.openskimap.org/geojson/ski_areas.geojson` (21 MB; used only by the offline
    index build, never by visitors)
- Raw personal GPS data never enters the repository (unchanged rule from the Atlas).

## Approaches considered

1. **Live query (chosen).** Ship a small resort index; when a visitor picks a resort, fetch its pistes and
   lifts from Overpass for that resort's area. Global coverage, always current, tiny repository. Cost: a few
   seconds per resort, and Overpass rate limits if traffic grows. Responses are cached in the visitor's
   browser so a resort is fetched once.
2. **Pre-generated files.** Pistes for every Alpine resort stored as static files on the site. Instant and
   independent of Overpass, but limited to pre-processed regions, tens of MB in the repository, and manual
   refreshes. Kept as the fallback if Overpass limits become a problem; both can coexist (static file first,
   live query otherwise).
3. **OpenSkiMap tiles directly.** No published permission for third-party sites, and the project asks users
   to keep load on its servers low. Rejected.

## Phases

### Phase 0: refactor (no visible change)

Turn the Atlas pipeline into a library that runs in both Node and the browser, without changing what the
Atlas build produces.

- `src/lib/atlas/` holds pure code: no `fs`, no `node:` imports, no import of the personal Atlas config.
  Settings arrive as arguments with defaults from a `style` module.
  - `project`, `paths`, `segments`, `panels`, `labels` (today's label placement in `peaks.mjs`),
    `overview` (numeral placement): moved as they are.
  - `terrain`: elevation grid from a tile getter `(z, x, y) => RGBA pixels` instead of reading files;
    hillshade returns raw alpha values, PNG encoding is the caller's job; contours and `terrainSvg` as now.
  - `render`: one function that draws a map of an area (frame + scale + style + line layers + marks) and
    returns the terrain SVG, the lines SVG and placed labels. Today `build.mjs` does this inline three times
    (region panels, overview, Swiss detail); afterwards it calls `render` three times.
  - `style`: palette, line widths, fades, contour steps, phone variants, as one object of defaults.
- `scripts/ski/` keeps only the Node side: the disk tile cache, the OSM peak cache, my nine regions
  (`config.mjs`), FIT reading, and a short `build.mjs`.
- Language stays JavaScript (`.mjs`) so the existing `node:test` suite keeps running unchanged.
- **Proof of no change:** before the refactor, keep a copy of `src/data/ski/atlas.json` and every file in
  `public/ski/`; after it, rebuild offline and require every file to be byte-identical, plus the full test
  suite green.
- The hand-set label sides in `src/components/ski/RegionMap.astro` (28 names, including top / top-left /
  top-right sides the generator does not model) move into data, and the label box learns those sides so
  they are collision-checked. This is the one deliberate output change and lands as its own commit after the
  byte-identical refactor, with a before/after screenshot check of `/ski/`.
- Precondition (met): the Atlas changes are committed (26603ba), so the refactor starts from a clean tree.

### Phase 1: piste poster tool

#### Page and flow

- URL `/ski/make/` (my call). Linked quietly from the end of `/ski/`; not in the site header.
- One page, three parts:
  1. **Pick:** a search box over the resort index (name, locality, country), results as a list; picked
     resorts appear as chips, maximum nine, removable.
  2. **Preview:** the poster, drawn progressively as each resort's data arrives (a resort panel shows the
     terrain first, then pistes when the query returns).
  3. **Download:** Poster or Maps only; SVG or PNG; for Maps only, all panels or one.
- Title is editable (default: the picked resort names joined by " · "). No other free text.

#### Resort index

- Built offline by a Node script from OpenSkiMap `ski_areas.geojson`, committed as a static JSON file served
  with the page (measured: 4,244 named downhill areas with run statistics ≈ 290 KB, ≈ 113 KB gzipped).
- Kept: areas whose `activities` include `downhill`, with a name, status `operating`, and downhill run
  statistics.
- Per resort: id, name, locality, region, country code, a query box, `runConvention`, and the poster
  statistics (downhill piste length per difficulty, highest point).
- Names (decided in review): the poster draws Latin script only, so the embedded fonts stay the site's
  latin / latin-ext subsets. OpenSkiMap names are often comma-separated alternatives
  (`白馬八方尾根, Hakuba Happo One`); the index keeps the first alternative in Latin script and drops resorts
  with none. Measured on 2026-12-20: 851 of 4,103 operating resorts have a non-Latin name; most Japanese ones
  carry a Latin alternative (Niseko, Hakuba are kept), most Chinese ones do not and are dropped. Search
  matches the kept name with accents folded. Peak names follow the same rule: a peak without a Latin name is
  not labelled.
- Query box: the polygon's bounding box; for areas stored only as a point (about half), derived from
  OpenSkiMap's `viewportHint` (centre, width and height in metres). Padded by the Atlas panel margin (2 km).
- Rebuilt by hand when wanted (a few times a season); the build records the OpenSkiMap download date in the
  file.

#### Map data per resort

- One Overpass query per resort for its query box: downhill pistes (`piste:type=downhill`, ways and area
  outlines) with `piste:difficulty`, and lifts (`aerialway=*` except pylons and stations). Peaks for labels
  with the Atlas's existing query (named `natural=peak` with `ele`).
- Cached in the browser (Cache API or IndexedDB) by resort id, so a resort is fetched once per visitor.
- Requests run one at a time, with the Atlas's retry and back-off. On failure the panel keeps its terrain and
  shows a short note ("Piste data unavailable, try again"); the poster can still be downloaded.
- A resort with no piste data in OSM draws terrain, lifts if any, and its resort dot.

#### Drawing

- Terrain, contours, hillshade, feathered edge, paper grain, fonts: exactly the Atlas style, through the
  shared `render` and `style`.
- Pistes coloured by difficulty in the Atlas palette:
  - novice and easy: Klein blue `#1237B0`
  - intermediate: vermilion `#B43521`
  - advanced and expert: ink `#1B1D21`
  - freeride and unknown: pencil grey, thinner
  This follows the European convention whatever the resort's `runConvention`, so every poster uses one
  legend. Piste lines keep the ink filter of the Atlas tracks.
- Lifts: the Atlas lift style (grey dotted).
- Resort dot (small dark red) at the resort's locality; resort name and up to a few peak names, placed by the
  existing label code at poster scale.
- Panels are not at a common scale: each fits its grid cell and carries its own scale bar (the same choice
  as the Atlas's one-screen regions, where each region's row has its own 2 km bar).
- Panel scale and terrain zoom follow the area's size, so a large area (Portes du Soleil, Sella Ronda) gets a
  coarser scale and zoom instead of hairline pistes. The query box is capped at 40 km a side around the
  area's centre; pistes beyond the cap are not drawn.
- Overlapping picks (decided in review) merge into one panel, as the Atlas merges overlapping frames
  (`framePanels`): one numeral, the names joined with " · ". Statistics count each piece of piste once: when
  one picked area lies at least 80 % inside another picked area (Courchevel inside Les Trois Vallées), only
  the outer area's figures are counted; partly overlapping areas are summed.
- **New renderer, not moved code.** On `/ski/` every mark, label, numeral, scale bar and the paper grain are
  HTML and CSS layered over the SVGs. The poster needs all of them drawn inside one SVG: resort dots, peak
  triangles, labels with the existing side rules, numerals, scale bars, legend, title and statistics, and the
  paper grain. This is planned as its own piece of work (`compose`) in `src/lib/atlas/`.

#### Poster layout

- Portrait, A-series ratio (1:√2).
- Top to bottom: title; statistics row; overview map with red dots and roman numerals; resort panels in a
  grid of two or three columns, each with numeral, name and country; legend (difficulty colours, lifts);
  attribution line.
- Statistics (from the index): number of resorts, total downhill piste length, highest point. In phase 2,
  with the visitor's tracks, these become days, descent and highest point, as on `/ski/`.
- Overview (decided in review, option A):
  - **One resort:** no overview; the single panel takes its place.
  - **Picks within one mountain range:** frame around the picked resorts (padded like the Atlas overview),
    terrain at an overview scale chosen from the frame's size, contour interval scaled with it so it never
    turns into a grey smudge.
  - **Picks too far apart for one terrain frame** (frame wider or taller than about 800 km): the overview
    becomes a land-outline map in the style of the Europe locator on `/ski/` (land in pencil grey, no
    contours), with the red dots and numerals. The outline is drawn from low-zoom terrain tiles as the
    locator is; the projection is equirectangular around the frame's middle latitude, which is acceptable at
    this scale. Dots that land within a few millimetres of each other on the poster are placed by the
    existing numeral placement so numerals stay legible.

#### Downloads

- **Poster:** the composed layout above as one SVG, or PNG rendered from it.
- **Maps only:** the overview and panels without title, statistics, legend or attribution text (attribution
  stays as a small line on each map image, required by the licence). All panels as one image, or one panel.
- Downloaded SVGs must be self-contained: hillshade embedded as data URLs; text either with the fonts
  embedded (subset IBM Plex Sans and Fondamento) or converted to outlines, so the file looks the same
  without the site's fonts. PNG export draws that SVG onto a canvas, so the same requirement applies.
- PNG size: long side about 7000 px for the poster (A2 at 300 dpi is 4961 × 7016); panels proportionally.
  Phones (decided in review) get a PNG capped at about 16 megapixels (iOS Safari's canvas limit, roughly
  3400 × 4860 for the poster) and are pointed to the SVG for printing; no tiled rendering.

#### Performance

- Terrain grids, contours and hillshade are computed in a Web Worker so the page never freezes.
- Terrain tiles fetched by the browser at the same zoom levels the Atlas uses for the same scales; cached by
  the browser.

### Phase 2: the visitor's own tracks (outline only)

- Inputs: several GPX or FIT files, a folder, or a Strava / Garmin export zip, read in the browser.
- Tracks are grouped into resorts by proximity to the picked (or nearest indexed) resorts, drawn with the
  Atlas track style over the pistes (pistes then step back to a lighter weight), and the statistics switch to
  days, descent and highest point.
- Phase 0 must therefore keep line layers generic (`render` takes any number of styled line sets), and the
  GPX/FIT readers belong in `src/lib/atlas/readers/`.

## Privacy

- No visitor file or choice is sent to a server of mine (there is none).
- The servers the map is drawn from see which areas are requested: Overpass sees the query boxes of the
  picked resorts, the tile server sees terrain tile requests. This is inherent to drawing the map and is
  stated in one line on the page.

## Testing

- Pure library code: `node:test`, as today, runnable in Node.
- Phase 0: the byte-identical rebuild check and the full existing suite.
- Phase 1: unit tests for the index builder (filtering, query boxes from polygons and from viewport hints),
  the Overpass response → line layers conversion (difficulty mapping, lifts, unknowns), poster layout for 1,
  2, 3, 5 and 9 resorts (no overlaps, nothing outside the page), and self-contained SVG export (no external
  references). Browser checks of the page with real resorts at desktop and phone widths.

## Left to the builder

- Module boundaries inside `src/lib/atlas/` beyond those named above.
- Cache technology (Cache API or IndexedDB) and the worker messaging shape.
- Font embedding versus text-to-outline, judged on file size and fidelity.
- Grid column count rule (two or three columns) and the exact poster type sizes, within the Atlas style.
- Overview contour interval and terrain zoom rule, as long as the overview never reads as a grey smudge.
- Search matching details (accents, alternative names).

## Addendum: what the build changed (2026-12-20)

Where the build differs from the text above, this section wins.

### Changes against the spec

- `LABEL_SIDES` moved out of the Atlas build into `scripts/ski/config.mjs`. Map drawing, terrain, piste conversion, fonts and layout live in a shared `src/lib/atlas/`, used by both the Atlas build and the browser tool (`src/lib/atlas/browser/app.mjs`). The Atlas output was checked byte for byte against the pre-change snapshot.
- The map renderer places no labels. Callers place them: the Atlas at two scales, the poster at its own.
- Poster layout: the overview takes at most 22 % of the page (the plan had 32 %); the grid uses 1 to 3 columns, whichever gives the largest smallest map; the last row is centred; rows are sized to content. Maps-only mode has one attribution line for the whole page instead of one per map. The overview is hidden when the poster has a single panel. Map labels on the poster are short forms of the index names.
- The panel minimum is a longer side of at least 180 units, and three tall resorts get maps of about 246 units (the plan aimed for 270).
- The page shows "Waiting" for queued resorts and "Loading" for those in flight. Downloads stay disabled until at least one resort is picked.
- The dev hook `?endpoint=` (Overpass override) works only on localhost.
- Resort index: `id` is 10 characters; the file is up to 1 MB uncompressed and at most 400 KB gzipped. Search ranks names whose first word starts with the first query token first.
- Terrain zoom is the smallest z of at most 12 whose cell size fits the map scale.
- Fonts are embedded as base64 woff2 (Plex latin and latin-ext, Fondamento). Exported SVG is about 3.9 MB with no external references.
- Measured PNG sizes: 4961×7016 on desktop (about 53 MB), 3363×4756 on a phone (about 16 megapixels, with a note on the page).

### Rulings

- Work happened on a branch in the main checkout, because the Atlas build reads local-only `data-raw/`.
- The page tests are in a new `scripts/ski/test/make-page.test.mjs`; `src/pages/ski.astro` and `page.test.mjs` were left alone because another session has uncommitted edits in them.
- Browser checks (desktop and 375 px phone, real Overpass) were done by hand, not by the implementer.

### Open items

- `/ski/` does not yet link to `/ski/make/`. The link waits until the other session's edits to `src/pages/ski.astro` and the ski components are landed.
- Known minor items, not fixed:
  - Grid layout throws on zero panels (the page prevents this); `arrange()` returns a layout under 180 units at its floor without a flag.
  - A removed pick's in-flight Overpass request is not aborted; tile fetches and worker jobs have no timeouts and no retry for a single failed tile.
  - A terrain failure reuses the "Piste data unavailable" text; a resort reads "Loading" while its terrain job is still queued; no note on download while maps are still loading.
  - Status rows lose Retry focus and lack `aria-live`; no "No resorts found" message; Enter on an already-added option does nothing visible.
  - The preview re-parses a multi-MB SVG on every recompose; the sticky controls can overflow a short viewport.
  - The desktop PNG is large because the paper grain does not compress.
  - The outline overview for far-apart picks (Alps plus Japan) is a thin strip.
  - Peaks without an altitude print "undefined"; names with `& < "` have no test; the browser queue logic in `start()` is untested.
  - Editors such as Inkscape and Illustrator ignore the embedded `@font-face` data URLs (not checked by hand).
