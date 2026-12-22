# Ski poster as an open-source package

**Status:** approved in chat, 2026-12-21 (new repository, published to npm).

## Intent

The poster tool at `/ski/make/` becomes a project of its own, `piste-poster`, that anyone can run or embed. This site
uses the published package. The page keeps its address, look and behaviour.

## Approaches

- **npm package in a new public repository (chosen).** One versioned source for the tool and for the Ski Atlas build.
- GitHub tag as the dependency: no npm account needed, but harder for others to install.
- Submodule or iframe: awkward updates; an iframe also breaks page height and file drops, and the Atlas build could
  not use the code.

## Design

- New repository `XinyangWuEthz/piste-poster`, MIT, starting from one clean commit.
- It holds everything in `src/lib/atlas/`, the form (now plain HTML and CSS instead of Astro components), the three
  fonts the posters embed (OFL), the resort index (ODbL) with its generator, and their tests.
- `posterHtml({ heading, intro })` returns the markup, so a static site can render it at build time. `mount(root,
  { heading, intro, fonts, resortsUrl })` fills `root` if it is empty and starts the tool. One per page.
- `piste-poster/lib/*` exposes the drawing modules, which the Ski Atlas scripts here need. No stability promise.
- `npm run dev` in the package starts a standalone page.
- Here: `/ski/make/` keeps the site's layout, heading and intro. The atlas data, region config, ski days and
  `scripts/ski/` build stay here and import the package.

## Non-goals

New poster features, a second hosted copy, a stable drawing API.

## Checks

The package's tests, the site's tests, and a before/after comparison of `/ski/make/`.
