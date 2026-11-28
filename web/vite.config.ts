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

export default defineConfig({
  plugins: [react(), tailwindcss(), pdfjsAssets],
  build: {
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
