# Xinyang Wu Portfolio

Personal site of Xinyang Wu, Software Engineer working on applied AI and ML systems: reliable AI systems in production and efficient LLM post-training and inference.

## Local Development

```bash
npm install
npm run dev
```

The dev server runs locally and serves the Astro site.

## Build

```bash
npm run build
npm run preview
```

The static output is written to `dist/`.

## Deployment

This repository includes `.github/workflows/deploy.yml` for GitHub Pages deployment through GitHub Actions.

1. Create a GitHub repository named `XinyangWuEthz.github.io`.
2. Push this project to the `main` branch.
3. In GitHub, open `Settings -> Pages`.
4. Set the source to `GitHub Actions`.
5. Push to `main` or run the workflow manually.

## Resume

The homepage links to `public/Xinyang_Wu_CV.pdf`. Replace that file when the CV changes, keeping the public filename.

## Update Projects

Edit `src/data/projects.ts` for project cards, `src/data/skills.ts` for the focus section and `src/data/experience.ts` for experience and publications.

## Update Experience

Edit `src/data/experience.ts` to update experience cards.

## Update Technical Focus

Edit `src/data/skills.ts`. Keep this section narrow: backend systems, AI infrastructure, cloud native / DevOps, and observability.

## Add Notes

Add a new `.mdx` file under `src/content/notes/` with frontmatter:

```md
---
title: "Title"
date: 2026-06-06
summary: "Short practical summary."
tags: ["Tag"]
---
```

Notes are listed automatically on `/notes/` and on the homepage.

## Update the Ski Atlas

1. Add new FIT files to the local `data-raw/ski/garmin/fit/` folder. Keep the previous days there too. Register new resorts and regions in `scripts/ski/config.mjs` with unique names and stable region IDs.
2. Run `npm run ski:build` to regenerate the maps, region statistics and ridge illustrations. New regions use terrain from their largest map panel. To choose a particular summit and viewing angle, add an entry keyed by region ID in `scripts/ski/ridges.mjs`.
3. Run `npm run build` and then `npm run test:ski`. Review `/ski/#atlas-index` and commit the updated `src/data/ski/atlas.json`, `public/ski/` assets and any new public peak caches in `scripts/ski/osm-peaks/`. Keep raw tracks and terrain tiles local.

The site build reads the generated files. Peak heights compare daily distance, daily descent or the highest point reached on skis. Distance and descent come from all alpine skiing sessions in the FIT files, before map trimming. Both are stored in metres and averaged over distinct local ski days per region. The summit illustrations are arranged by region rank and their widths are for spacing only.

## Ski Poster Tool

`/ski/make/` lets a visitor pick resorts and download a poster as PDF (the default), JPG or SVG. Piste and lift data is fetched in the browser from Overpass and terrain from AWS terrain tiles. Only the resort search list is prebuilt. To rebuild it, download `https://tiles.openskimap.org/geojson/ski_areas.geojson` (OpenSkiMap) to `data-raw/ski/openskimap/ski_areas.geojson`, then run:

```bash
npm run ski:resorts -- --in data-raw/ski/openskimap/ski_areas.geojson --out public/ski/make/resorts.json --date YYYY-MM-DD
```

Use the download date for `--date`. Commit the updated `public/ski/make/resorts.json`. `data-raw/` is local-only and is never committed.

Data credits come from the `ATTRIBUTION` constant in `src/lib/atlas/compose.mjs`, which is also printed on the posters: "© OpenStreetMap contributors (ODbL) · OpenSkiMap · Contours and mountain relief from AWS Terrain Tiles (Mapzen), built from SRTM, EU-DEM (produced using Copernicus data) and other public sources". Piste and lift data comes from OpenStreetMap via Overpass.

The poster's top band draws an engraved mountain per map panel from real terrain. The page tries these Overpass servers in order and falls back between them: overpass-api.de, overpass.openstreetmap.fr, overpass.private.coffee, overpass.kumi.systems.

Visitors can add their own ski days by dropping GPX or FIT files (also `.gpx.gz` and `.fit.gz`, and whole folders, but not zip archives) on the page. The files are read in the browser and never uploaded: map requests only use resort areas. Each day is matched to a resort (`src/lib/atlas/match.mjs`), everything within 300 m of where it starts and ends is cut from both ends of the track, and its runs and lifts are drawn over grey pistes with a line of days, distance and descent under the resort's name (`src/lib/atlas/tracks.mjs`). `fit-file-parser` loads only when a FIT file is read.

They can also add the CSV Garmin Connect exports for one ski activity (a row per run and a summary; not an activity list). It has no positions and no date, so the visitor sets the date and picks one of the poster's resorts on its row, and only the numbers line changes. The file is recognised by its runs adding up to the summary (`totalsFromCsv` in `src/lib/atlas/days.mjs`), not by its header, which is in the account's language. If the GPX or FIT of the same activity is added too, that one counts.

Every text on the poster except the data credit can be changed by clicking it on the preview (`src/lib/atlas/browser/textEdit.mjs`); an emptied text returns to the poster's own. The credit is fixed because OpenStreetMap's licence requires it.

Paper sizes are listed in `src/lib/atlas/paper.mjs`: A4 to A1, 30 × 40 to 60 × 80 cm, and 11 × 14 to 24 × 36 in, each portrait or landscape, plus a phone screen of 1080 × 1920 px (JPG or SVG, portrait only). The layout is drawn for the chosen sheet, whose short side is always 1000 units. JPG and PDF aim for 300 dpi, capped at 36 megapixels on desktop and 16 on phones. Under the Download button a line gives the pixels and dpi the file will have, and each format shows its approximate size (`src/lib/atlas/sizes.mjs`). The PDF is one page at the sheet's size, holding the rasterised poster as a JPEG (`src/lib/atlas/pdf.mjs`, no dependency). The SVG states its size in millimetres. For downloads, mountain prints are engraved again at up to 4× so they reach 200 dpi on the chosen sheet.
