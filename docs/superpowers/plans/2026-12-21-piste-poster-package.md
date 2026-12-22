# piste-poster package: implementation plan

**Goal:** move the poster tool to the npm package `piste-poster` and use it here.
**Spec:** `docs/superpowers/specs/2026-12-21-piste-poster-package-design.md`

**Constraints:** `/ski/make/` keeps its address, look and behaviour. No personal ski data in the package. Element ids
stay as they are.

**Review focus:** the worker, fonts and resort list resolve from `node_modules` in both `astro dev` and `astro build`;
the FIT parser stays in a chunk of its own; rules of one form section do not reach another once Astro's scoping is gone.

- [x] **1. Package core.** `~/projects/piste-poster`: `src/*.mjs` and `src/browser/*.mjs` from `src/lib/atlas/`,
  `fonts/`, `data/resorts.json`, `scripts/build-resort-index.mjs`, `scripts/resort-index.mjs`, `test/`. Tests pass.
- [x] **2. Package page.** `src/browser/markup.mjs` (`posterHtml`), `src/style.css`, `src/fonts.css`, `src/index.mjs`
  (`mount`), `index.html` for `npm run dev`. The checks of `make-page.test.mjs` run against `posterHtml()`.
- [x] **3. Site.** Import `piste-poster` in `src/pages/ski/make.astro` and `scripts/ski/*.mjs`; remove
  `src/lib/atlas/`, `src/components/ski/make/`, `public/ski/make/resorts.json` and the moved tests.
- [x] **4. Verify** with the packed tarball: both test suites, build, dev server, page comparison, a download.
- [x] **5. Release.** Push the public repository, publish 0.1.0 to npm, install it here from the registry, verify again.
