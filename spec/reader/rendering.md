# Reader: smooth pages, one or two at a time

## Demand

- "u need to optimize pdf rendering. it is slow and laggy during scroll and zoom" *(user, 2026-11-28)*
- "also, support 2 pages together mode" *(user, 2026-11-28)*
- "paperbank gui pdf viewer is a bit slow, make it at least 50% faster" *(user, 2026-11-28)*

## Behaviour

- **Loading.** `GET /pdf/<id>` answers byte ranges (`Accept-Ranges: bytes`, 206 with `Content-Range`), so pdf.js draws the first page before the whole file has arrived, and is cached for good (`private, max-age=31536000, immutable`): the bytes of a paper never change, its id is their sha256. Only the asked range is read from disk.
- **Opening.** The server holds one idle read-only connection to `index.db` for its whole life. On a network filesystem (the library's `/scratch` is NFS) SQLite rebuilds a database's shared WAL index whenever its last connection closes, and the reader's first requests (paper, notes, PDF) opened together then waited 2 to 10 s for each other; with the held connection they open in milliseconds. Connections are kept alive (HTTP/1.1), so a PDF's pieces do not each open a new connection through a remote tunnel.
- **Canvas size.** A page's full canvas is capped at 2^23 pixels (pdf.js's default is 2^25). Zoomed past that, pdf.js draws a sharp canvas of the visible part only (its detail canvas, with optimised partial rendering), so text stays crisp while a zoom step redraws a quarter of the pixels.
- **Zoom.** Ctrl/Cmd + wheel steps are gathered into one scale change per animation frame.
- **Scroll.** Turning the page, or the zoom readout changing, does not re-render the marks of every page: each page's layer is memoised, its notes are grouped by page once per change of the notes, and its handlers keep one identity.
- **Two pages.** A book button in the top-right row lays pages out two side by side (1 and 2, then 3 and 4) and back to one. Fit-to-width then fits the pair. The choice is remembered in this browser.

## Never

- A server whose requests open `index.db` with no connection to it held open.
- A full-resolution canvas of the whole page at every zoom step.
- `Cache-Control: no-store` on a paper's PDF.

## Status

- Met in the code. Timed 2026-11-28 in headless Chromium on the Fornax login node, against the library on `/scratch`, three runs each: page 1 of a 13-page 2.3 MB paper appeared in 2.0 to 4.0 s before and 0.52 to 0.75 s after; of a 46-page 44 MB paper in 0.76 to 4.2 s before and 0.65 to 0.77 s after; with 30 ms added per request, 2.8 to 5.9 s before and 0.96 to 1.06 s after. A jump to a far page (0.2 to 0.5 s) and scrolling were unchanged: that time is spent drawing. Larger range pieces (1 MB) were tried and made a far jump slower, so pdf.js's 64 KB default stays. Not yet timed in the user's browser.

## Where it lives

- `src/paperbank/serve.py` (`send_pdf`, `open_index`, `protocol_version`), `web/src/reader/viewer.ts` (`MAX_CANVAS_PIXELS`, `setSpread`), `web/src/reader/useViewer.ts`, `web/src/reader/PageLayer.tsx` (`memo`), `web/src/reader/ReaderPage.tsx` (wheel, `byPage`, `handlers`, the book button).

## Checks

- `tests/test_notes.py::test_attached_files_and_pdf_ranges` (ranges and cache header); `cd web && pnpm build`.
