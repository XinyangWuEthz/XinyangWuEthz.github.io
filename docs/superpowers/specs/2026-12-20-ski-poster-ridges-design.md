# Ski poster: ridge band and hardening — design

Date: 2026-12-20. Follows `2026-12-20-ski-poster-tool-design.md` (the tool as merged in PR #6, live at
`/ski/make/`). That spec and its addendum stay binding except where this one changes them.

## Intent

Make the poster tool usable by anyone, every time, and give each poster the strongest image of the Ski
Atlas: an engraved mountain for each resort, drawn from the real terrain, in a band across the top of the
poster, as the Atlas opens with its ridge panorama.

The owner's words: the tool should generate a picture of the mountain from its shape, like the first image
of the Atlas, not only the terrain map; and the goal is to make it really usable with the edge cases covered.

## Goals

1. **Ridge band.** One engraved mountain per map panel, side by side across the top of the poster in panel
   order, each with its roman numeral and its summit's name and height. It replaces the overview map (owner's
   choice "Ridge band on top"; the overview's terrain/outline modes are removed).
2. **Reliable data.** A resort's pistes load even when the main public Overpass server is down.
3. **No stuck states.** Every request ends: drawn, or a note with Retry. Nothing waits forever.
4. **Honest downloads.** A download says what it is missing (still loading, or failed).
5. **Edge cases covered** (list below), each pinned by a test.
6. **Linked from `/ski/`** with the quiet line "Make one for the resorts you have skied →".

## Non-goals

- Visitor GPS tracks, accounts, server-side code (unchanged from the first spec).
- A visitor choosing the mountain's viewpoint by hand (possible later; not now).
- Pre-generated piste files.
- Changing the Atlas page's look. The Atlas's own ridge prints must stay byte-identical.

## Anti-goals

- A mountain that is clipped flat at the top, drawn from missing terrain, or a different mountain than the
  resort's famous one when the Atlas already knows the right view.
- A spinner or "Loading…" that never ends.
- Sending a visitor's choices anywhere beyond the map data servers named on the page.

## Evidence (2026-12-20)

- A throwaway spike (`tmp/ridge-spike/`, not committed) drew automatic views for 14 resorts across the
  Alps, Japan and North America with the Atlas engraving code unchanged. All read as Atlas prints.
  - "Highest point in the resort's box" picked the Lyskamm side at Zermatt, not the Matterhorn: the summit
    must come from named peaks and the Atlas's hand-set views, not raw height alone.
  - Looking from the lowest of four neighbours (the Atlas's fallback) clipped the summit flat in 2 of 14;
    choosing among 16 bearings by visible relief was better in every case, but still clipped once.
  - 7–24 s per resort in Node including tile downloads; the engraving itself is about a second.
- `overpass-api.de` timed out (40 s, no answer) while `overpass.private.coffee` and `overpass.kumi.systems`
  answered in 0.2 s, both with `Access-Control-Allow-Origin: *`.

## Design

### Ridge view per panel (pure, `src/lib/atlas/ridge.mjs`)

- The Atlas's engraving (`project`, `sampleFloor`, `projectFaces`, `engrave`, the noise) moves from
  `scripts/ski/ridges.mjs` into the shared library. `scripts/ski/ridges.mjs` keeps only the Node parts
  (disk tiles, sharp output) and the Atlas output stays byte-identical.
- `engrave(view, { scale = 1 })` draws at `760·scale × 380·scale` pixels. At scale k it is the same drawing at
  k× resolution: every pixel-space frequency, offset and kernel divides by k. The poster uses scale 2.
- Summit choice, in order:
  1. A hand-set Atlas view whose summit lies inside the panel's box (the existing nine views move to the
     library with their bearing, width, relief and seed).
  2. Else the named peak (from the panel's Overpass data) inside the box with the largest `prominence` tag;
     then peaks with a `wikidata` tag; then the highest `ele`.
  3. Else (no named peak, or piste data failed) the highest terrain sample inside the box.
  The summit is then moved to the highest terrain sample within 300 m of it.
- Bearing: the one of 16 (every 22.5°) with the largest visible relief (summit minus `sampleFloor`).
- Width 6000 m (hand-set views keep theirs). Relief = 0.85 × visible relief, at least 300 m, then raised in
  steps of 15 % until the outline's highest point is at least 4 % below the top edge (at most 8 steps).
- Missing terrain: if `sampleFloor` is not finite, retry with width × 0.75 (twice); then the view fails.
- Seed: a stable hash of the panel key, so a resort's texture never changes between visits.

### Rendering (browser)

- A new worker job kind `ridge`: tiles at z12 covering the summit ± width (about 9–16 tiles, fetched through
  the existing cache), the view inputs, and for summit rule 3 the panel's tiles. It returns the ink as a PNG
  data URL (`PALETTE.ink` with the engraving as alpha) and the chosen summit's name, height and position.
- The ridge job waits for the panel's piste data (it needs the named peaks); if that fails, it uses rule 3.

### Band layout and drawing

- `layoutPoster` / `layoutMaps` take `band: { count }` instead of `overview`. The band spans the content
  width; each print is 2:1, slot width = content width / count × 1.35 (neighbours overlap at their faded
  sides, as on the Atlas), height = slot width / 2, at most 22 % of the page height (the overview's cap). The
  band shrinks (down to 30 %) before any map falls below `MIN_MAP_SIDE`, as the overview did.
- One panel gets one print, centred. No band on a single-map download (`only`).
- Under each print: its numeral (Fondamento); above its summit: "Name 4 478" in the Atlas's peak-label style.
- A print that is still loading or failed leaves its slot empty but keeps the numeral.
- The overview map, `overviewMode`, `overviewScale`, `outlineSvg` and the overview status line are removed.

### Data reliability

- `overpass()` takes `endpoints` (default: overpass-api.de, overpass.openstreetmap.fr, overpass.private.coffee,
  overpass.kumi.systems) and rotates to the next endpoint on each attempt, per-attempt timeout 30 s, one attempt per
  endpoint. The page starts later requests at the endpoint that last answered (2026-12-20: three of the four were
  down at once, so the list is long on purpose). A 200 response whose
  `remark` says "runtime error" counts as a failed attempt. A `signal` aborts it (removed pick).
- The privacy line stays true as written; the README names the servers.

### No stuck states

- Tile fetches abort after 30 s; worker jobs fail after 90 s (the worker is restarted). Both end in the panel's
  note with Retry.
- Removing a pick aborts its in-flight Overpass request at once, so the queue moves on.
- Overpass cache entries older than 30 days are refetched (terrain tiles never change and stay cached).

### Honest status and downloads

- Status rows: "Waiting…" whenever a resort's next step is queued (pistes or terrain), "Loading…" while one
  is in flight. A "Mountains" row covers the band ("Mountain view unavailable, try again" + Retry for the
  failed prints only).
- Download notes: still loading → "Some maps were still loading, so they are missing from this file."; failed
  → "Some maps could not be drawn, so they are missing from this file."; both may show.

### Other edge cases

- A merged panel spanning two countries shows both: "Switzerland · Italy".
- Status rows are updated in place, so Retry keeps keyboard focus; failures are announced (`aria-live`).
- "No resorts found" is announced reliably (the live region exists while empty).
- `piste:difficulty` values are matched case-insensitively and only as own keys.

### `/ski/` link

- The quiet line at the end of `/ski/` links to `/ski/make/`; the page test pins it. Not in the header nav.

## Approaches considered (ridge band)

1. **Automatic view in the browser from the shared engraving (chosen).** Works for every resort; the spike
   shows the look holds. Cost: a second terrain job per panel.
2. **Pre-rendered prints for a list of famous resorts.** Best framing, but limited coverage and static files;
   the hand-set Atlas views are kept as overrides instead.
3. **Silhouette only (outline of the skyline).** Cheap but loses the engraving that makes the Atlas image.

## Left to the builder

- Exact label sizes, the numeral position under each print, and the PNG encoding details.
- How the ridge job is queued relative to panel terrain jobs (serial worker queue is fine).

## Review Focus (see the plan)

The plan's Review Focus lists the inputs most likely to break this for a visitor.

## Addendum (implementation decisions)

Where the build departed from or filled in the spec above.

- **Overpass endpoints:** four are used, in this order: overpass-api.de, overpass.openstreetmap.fr, overpass.private.coffee, overpass.kumi.systems. Each gets one attempt. A page starts later requests at the endpoint that last answered. A 200 response with an HTML body counts as a failure. The spec named three; public mirrors fail independently and three of the four were down when this was built.
- **Relief rule:** free views pin the top edge just above the summit, at summit + max(4 % of relief, 40 m), with relief = max(300, 0.85 × visible). The valley floor falls below the bottom edge, where the fade crops it. The ×1.15 guard steps (at most 8) apply only when a column would clip.
- **Hand-set views:** they keep the Atlas framing (180 m refine), so they match the Atlas byte for byte. A curated summit could miss higher ground 180–300 m away; none of the nine do.
- **Worker messages:** two kinds, 'summit' (rule 3, the highest cell in the box) and 'ridge' (the print). Rule 3 needs z12 tiles that depend on the summit found from box tiles, so one message cannot do both. Prints run in their own worker, so they never delay terrain.
- **Peak names:** non-Latin peak names fall back to name:en, for example Niseko Annupuri. Without it, Japanese resorts lose rule 2.
- **Preview images:** the preview shows prints (ink and paper) through object URLs. Downloads embed data URLs.
- **Paper under prints:** each print comes with its silhouette in the paper colour. The band draws paper, then ink, slot by slot in panel order, so a nearer mountain hides the one behind it, as on the Atlas. Where a hand-set view's nearest terrain stops above the bottom edge, the strip below it has no ink, so the poster leaves the paper clear there too; otherwise it would lay a pale wedge over the print behind. The Atlas keeps its paper there.
- **Recovered pistes:** a print made while some pistes had failed chooses its summit again once they all succeed. The same summit (or rule 3 again) only takes the new name and height, in place and without a worker job; a different summit, or a print that had failed, is drawn again.
- **Seabed:** poster prints clamp negative terrain samples to 0, so bathymetry never counts as terrain. Missing tiles stay voids, and the Atlas path is unchanged.
- **Headroom floor:** free views keep at least 40 m above the summit, since 4 % of the 300 m minimum relief is only 12 m. Hand-set views are unchanged.
- **Label rule:** neither name nor height gives no label, height only gives the height, name only gives the name. Labels appear only on slots that have a print.
- **Single panel:** the slot width is min(content / count × 1.35, content), so one print is centred and never wider than the content. The 1.35 overlap applies from two panels up.
- **Mobile colophon:** on phones the colophon links stack.

### Verified in the browser

- (a) Zermatt, Verbier and Trois Vallées give Matterhorn 4478, Mont Fort 3329 (hand-set) and Mont du Borgne 3153, with numerals I–III, all rows Drawn and blob: preview URLs.
- (b) Saas Fee alone at 375 px gives one centred print, no clipping, no horizontal overflow.
- (c) Nine Alpine picks give 8 panels (Zermatt and Saas Fee merge) and 8 prints, all rows Drawn.
- (d) `?endpoints=/no-such-path,fr` gets a 404 in 26 ms, then fr answers 200 and pistes draw.
- (e) Partial. Removals renumber and the queue keeps moving, but the servers answered too fast to catch a removal in flight. Unit tests cover it.
- (f) The SVG download (intercepted in the page, no file saved) is 3.5 MB with the band print as a data: PNG and no blob: URLs. The PNG was checked earlier: 4961×7016 with ink in the band slots.

### Known limitations

- Domes whose ground behind the summit falls much more gently than the 0.16 tilt (round tops, back slopes near 0.05) still clip at the top after 8 steps. The 40 m floor covers back slopes down to about 0.12.
- Below 1000 m of relief the 40 m floor does not grow with the guard's steps, so a view that still clips there is flattened by the steps without gaining headroom.
- Low in the fade, a nearer print's paper outlasts its ink (as on the Atlas), so where it overlaps a dark face behind it reads as a light band of mist.
- Land below sea level draws at 0 m in poster prints.
- At scale 2, the Matterhorn tip runs flat along the top edge (inherited Atlas framing).
- Prints are about 1.5 MB each inside SVG downloads.
- Search ranking, seen while testing and not caused by this plan: "Davos" adds Bündalift, "Chamonix" adds Petit Chamonix, and St. Anton's place name reads oddly.
