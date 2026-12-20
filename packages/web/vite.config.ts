/// <reference types="vitest/config" />
import { cloudflare } from "@cloudflare/vite-plugin";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";
import { defineConfig } from "vite";

const page = (p: string) => resolve(import.meta.dirname, p);

export default defineConfig({
  plugins: [react(), cloudflare()],
  server: { port: Number(process.env.PORT) || 5173 },
  // Tests that copy the sample firm or parse court PDFs take ~0.5 s alone but several seconds when
  // the whole suite runs at once; vitest's 5 s default made them fail at random under that load.
  test: { testTimeout: 30_000 },
  // Two pages in the browser build: the landing page at / and the dashboard at /app/.
  environments: {
    client: { build: { rollupOptions: { input: { landing: page("index.html"), app: page("app/index.html") } } } },
    // The Worker (wrangler.jsonc "expunction-ai") fills the court forms with pdf-lib, whose pako is
    // CommonJS: pre-bundle it so the dev Worker can load it (workerd has no require).
    expunction_ai: { optimizeDeps: { include: ["pdf-lib"] } },
  },
});
