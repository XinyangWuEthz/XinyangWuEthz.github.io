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

`/ski/make/` is the open-source package [piste-poster](https://github.com/XinyangWuEthz/piste-poster) in this site's layout. Change the tool, its texts and its resort list there. This repository holds only the page (`src/pages/ski/make.astro`): the heading, the intro and the fonts it serves.

To use a new version of the tool:

```bash
npm install piste-poster@latest
```

Then run `npm run build` and `npm run test:ski`, and commit `package.json` and `package-lock.json`.

The Ski Atlas scripts in `scripts/ski/` draw with the same code, imported from `piste-poster/lib/`. Those modules can change between versions, so after an update also check that `npm run ski:build` leaves the maps as they were.
