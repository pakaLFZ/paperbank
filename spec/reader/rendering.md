# Reader: smooth pages, one or two at a time

## Demand

- "u need to optimize pdf rendering. it is slow and laggy during scroll and zoom" *(user, 2026-11-28)*
- "also, support 2 pages together mode" *(user, 2026-11-28)*
- "paperbank gui pdf viewer is a bit slow, make it at least 50% faster" *(user, 2026-11-28)*
- "now fast enough. its still not smooth. make it 10 times faster" *(user, 2026-11-28)*

## Behaviour

- **Loading.** `GET /pdf/<id>` answers byte ranges (`Accept-Ranges: bytes`, 206 with `Content-Range`), so pdf.js draws the first page before the whole file has arrived, and is cached for good (`private, max-age=31536000, immutable`): the bytes of a paper never change, its id is their sha256. Only the asked range is read from disk.
- **Opening.** The server holds one idle read-only connection to `index.db` for its whole life. On a network filesystem (the library's `/scratch` is NFS) SQLite rebuilds a database's shared WAL index whenever its last connection closes, and the reader's first requests (paper, notes, PDF) opened together then waited 2 to 10 s for each other; with the held connection they open in milliseconds. Connections are kept alive (HTTP/1.1), so a PDF's pieces do not each open a new connection through a remote tunnel.
- **Canvas size.** A page's full canvas is capped at 2^24 pixels (pdf.js's default is 2^25). A page at fit width on a 2x screen (about 8.4 million pixels) is then one sharp canvas, drawn once. Zoomed past about 140 % of that, pdf.js draws a sharp canvas of the visible part only (its detail canvas, with optimised partial rendering), so text stays crisp while a zoom step redraws less. The cap was 2^23, just under a fit-width page on a 2x screen, so every scroll step redrew a detail canvas even on pages already drawn.
- **GPU canvases.** Pages are drawn into GPU-backed canvases (`enableHWA`), so a drawn page is not copied from memory to the compositor on every frame.
- **Drawing ahead.** Once the visible pages are drawn and scrolling and zooming have paused for 150 ms, the next three pages in the scroll direction are drawn, so reading on finds them ready. A fast scroll or a zoom draws only what it shows.
- **Off-screen pages.** Pages carry `content-visibility: auto`: those off screen are skipped in layout, painting and hit-testing. Search still scrolls to a match on any page, and text still selects.
- **Zoom.** Ctrl/Cmd + wheel steps are gathered into one scale change per animation frame.
- **Scroll.** Turning the page, or the zoom readout changing, does not re-render the marks of every page: each page's layer is memoised, its notes are grouped by page once per change of the notes, and its handlers keep one identity.
- **Two pages.** A book button in the top-right row lays pages out two side by side (1 and 2, then 3 and 4) and back to one. Fit-to-width then fits the pair. The choice is remembered in this browser.

## Never

- A server whose requests open `index.db` with no connection to it held open.
- A full-resolution canvas of the whole page at every zoom step.
- A canvas cap below a fit-width page on a 2x screen, so that scrolling redraws a detail canvas.
- `Cache-Control: no-store` on a paper's PDF.

## Status

- Met in the code. Timed 2026-11-28 in headless Chromium on the Fornax login node, against the library on `/scratch`, three runs each: page 1 of a 13-page 2.3 MB paper appeared in 2.0 to 4.0 s before and 0.52 to 0.75 s after; of a 46-page 44 MB paper in 0.76 to 4.2 s before and 0.65 to 0.77 s after; with 30 ms added per request, 2.8 to 5.9 s before and 0.96 to 1.06 s after. Larger range pieces (1 MB) were tried and made a far jump slower, so pdf.js's 64 KB default stays.
- Smoothness, timed 2026-11-28 in headless Chromium on the Fornax login node with a software GPU (SwiftShader, so canvases take the GPU path), a 2x screen, 1400 x 900: reading (eight times: scroll one screen in a quarter second, pause 1.5 s), main-thread work inside the scroll windows fell from 2.0 to 2.6 s to 0.29 to 0.33 s on the 44 MB paper and from 1.7 to 1.9 s to 0.26 to 0.28 s on the 2.3 MB paper (6.7 to 7.6 times less); tasks long enough to drop a frame (over 16 ms) fell from 25 to 58 to none. A 1 s scroll drew 43 to 55 frames before (slowest 50 to 283 ms) and 62 frames after (slowest 17 ms). A jump to page 30 of 46 took 0.41 to 0.79 s before and 0.27 to 0.30 s after. A zoom in and out costs as before (0.14 to 0.17 s of main-thread work during the gesture, sharp again after about 0.9 to 1.0 s).
- Tried and dropped: pdf.js 6.5's renderer worker (`GlobalWorkerOptions.rendererSrc`) moved drawing off the main thread but copied every page's drawing commands to it, about as costly; switching pointer hit-testing off while scrolling restyled every text element at each start and stop and doubled the work.
- Left: what remains in a scroll window is mostly each wheel step's hit test and dispatch, the price of the wheel listener that turns Ctrl/Cmd + wheel and pinch into PDF zoom. Not yet timed in the user's browser.

## Where it lives

- `src/paperbank/serve.py` (`send_pdf`, `open_index`, `protocol_version`), `web/src/reader/viewer.ts` (`MAX_CANVAS_PIXELS`, `ReadAheadViewer`, `enableHWA`, `setSpread`), `web/src/styles.css` (`.pdfViewer .page`), `web/src/reader/useViewer.ts`, `web/src/reader/PageLayer.tsx` (`memo`), `web/src/reader/ReaderPage.tsx` (wheel, `byPage`, `handlers`, the book button).

## Checks

- `tests/test_notes.py::test_attached_files_and_pdf_ranges` (ranges and cache header); `cd web && pnpm build`.
