import mdx from "@astrojs/mdx";
import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://XinyangWuEthz.github.io",
  integrations: [mdx()],
  output: "static",
  vite: {
    // A build must not replace the optimized modules used by an open dev server.
    cacheDir: process.env.NODE_ENV === "development" ? "node_modules/.vite-dev" : "node_modules/.vite",
    optimizeDeps: { include: ["d3-contour", "fit-file-parser"] },
  },
});
