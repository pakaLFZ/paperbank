/* pdf.js's worker with the fallbacks older WebKit needs (../polyfills.ts) loaded first: the worker runs apart from the page, so the page's fallbacks never reach it, and pdf.js's legacy worker calls Promise.withResolvers (Safari 17.4). */
import "../polyfills";
import "pdfjs-dist/build/pdf.worker.mjs";
