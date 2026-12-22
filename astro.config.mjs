import mdx from "@astrojs/mdx";
import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://XinyangWuEthz.github.io",
  integrations: [mdx()],
  output: "static",
  vite: {
    // A build must not replace the optimized modules used by an open dev server.
    cacheDir: process.env.NODE_ENV === "development" ? "node_modules/.vite-dev" : "node_modules/.vite",
    // piste-poster finds its worker, fonts and resort list next to its own files, so the dev server must not bundle it.
    optimizeDeps: { exclude: ["piste-poster"], include: ["piste-poster > d3-contour", "piste-poster > fit-file-parser"] },
  },
});
