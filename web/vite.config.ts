import { cpSync } from "node:fs";
import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, type Plugin } from "vite";

const outDir = resolve(__dirname, "../src/paperbank/web");

const pdfjsAssets: Plugin = {
  name: "pdfjs-assets",
  closeBundle() {
    const from = resolve(__dirname, "node_modules/pdfjs-dist");
    for (const folder of ["cmaps", "standard_fonts", "wasm", "iccs"]) {
      cpSync(resolve(from, folder), resolve(outDir, "assets/pdfjs", folder), { recursive: true });
    }
  },
};

/* pdf.js's legacy build, polyfilled for older WebKit: the modern build reads `Iterator` as it loads (Safari 18.4+) and calls `Map.getOrInsertComputed` (Safari 26.2+), and the app's window is the Mac's own WebKit, so on any macOS before 26.2 the modern build left a white window or a reader that failed (spec/app/desktop.md). */
const pdfjs = resolve(__dirname, "node_modules/pdfjs-dist");
const pdfjsLegacy = [
  { find: /^pdfjs-dist$/, replacement: `${pdfjs}/legacy/build/pdf.mjs` },
  { find: /^pdfjs-dist\/build\/(.*)$/, replacement: `${pdfjs}/legacy/build/$1` },
  { find: /^pdfjs-dist\/web\/(.*)$/, replacement: `${pdfjs}/legacy/web/$1` },
];

export default defineConfig({
  plugins: [react(), tailwindcss(), pdfjsAssets],
  resolve: { alias: pdfjsLegacy },
  worker: { format: "es" },
  build: {
    target: ["safari16.4", "chrome111", "edge111", "firefox114"],
    outDir,
    emptyOutDir: true,
    chunkSizeWarningLimit: 4000,
  },
  server: {
    proxy: {
      "/api": "http://127.0.0.1:8890",
      "/pdf": "http://127.0.0.1:8890",
      "/shot": "http://127.0.0.1:8890",
    },
  },
});
