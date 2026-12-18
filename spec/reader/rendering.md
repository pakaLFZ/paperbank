# Reader: smooth pages, one or two at a time

## Demand

- "u need to optimize pdf rendering. it is slow and laggy during scroll and zoom" *(user, 2026-11-28)*
- "also, support 2 pages together mode" *(user, 2026-11-28)*
- "paperbank gui pdf viewer is a bit slow, make it at least 50% faster" *(user, 2026-11-28)*
- "now fast enough. its still not smooth. make it 10 times faster" *(user, 2026-11-28)*
- "paper opening is too slow. also, zoom still feels laggy instead of real time smooth. use optimistic. e.g. when zoom use images instead of real time compute to improve performance. u can have more background work but the pdf laoding must be smooth" *(user, 2026-11-29)*

- "right now when I zoom out, it will auto center the page. no, no auto center so that user eye can focus on the same spot without such sudden jump" *(user, 2026-12-18)*; then "in the setting, add if turn on auto centering when zoomed out, and make it default on" *(user, 2026-12-18)*
## Behaviour

- **Loading.** `GET /pdf/<id>` answers byte ranges (`Accept-Ranges: bytes`, 206 with `Content-Range`), so pdf.js draws the first page before the whole file has arrived, and is cached for good (`private, max-age=31536000, immutable`): the bytes of a paper never change, its id is their sha256. Only the asked range is read from disk.
- **Opening.** The server holds one idle read-only connection to `index.db` for its whole life. On a network filesystem (the library's `/scratch` is NFS) SQLite rebuilds a database's shared WAL index whenever its last connection closes, and the reader's first requests (paper, notes, PDF) opened together then waited 2 to 10 s for each other; with the held connection they open in milliseconds. Connections are kept alive (HTTP/1.1), so a PDF's pieces do not each open a new connection through a remote tunnel.
- **Page pictures.** The server draws every page once into a picture (JPEG, 144 dpi, at most 2000 pixels wide) with pymupdf in a child process of low priority, and keeps it under `<root>/cache/pages/<aa>/<sha256>/<page>.jpg`; a paper's bytes never change, so neither does its picture, and the browser keeps it for good. A page that pdf.js has not drawn yet shows its picture, so a fast scroll, a zoom out or a jump never shows a blank sheet; pdf.js's sharp drawing covers it when ready. Asking for one page's picture queues the paper's other pages behind it, and `serve` draws page 1 of every library paper in the background, so any paper opens on a picture already made. Without the `[pymupdf]` extra there are no pictures and the reader draws as before.
- **Opening at once.** The moment a paper is opened, its page 1 picture stands where page 1 will be, before pdf.js has read the file; it gives way to the real page as soon as pdf.js has laid the pages out. One pdf.js worker is started with the app and kept for every paper, and pointing at a paper in the library for a moment starts loading it, so a click finds it already read.
- **Zoom as a picture.** Ctrl/Cmd + wheel, a pinch and Ctrl/Cmd + `+`/`-` scale the pages already on screen as one picture on the GPU (a CSS transform of the page column, about the pointer), so every step shows in the next frame and nothing is laid out or drawn while the gesture runs. 180 ms after the last step, the scale is set once in pdf.js at the same place, and the pages are drawn sharp in the background while the stretched ones stay on screen. The zoom readout follows every step.
- **Canvas size.** A page's full canvas is capped at 2^24 pixels (pdf.js's default is 2^25). A page at fit width on a 2x screen (about 8.4 million pixels) is then one sharp canvas, drawn once. Zoomed past about 140 % of that, pdf.js draws a sharp canvas of the visible part only (its detail canvas, with optimised partial rendering), so text stays crisp while a zoom step redraws less. The cap was 2^23, just under a fit-width page on a 2x screen, so every scroll step redrew a detail canvas even on pages already drawn.
- **GPU canvases.** Pages are drawn into GPU-backed canvases (`enableHWA`), so a drawn page is not copied from memory to the compositor on every frame.
- **Drawing ahead.** Once the visible pages are drawn and scrolling and zooming have paused for 150 ms, the next three pages in the scroll direction are drawn, so reading on finds them ready. A fast scroll or a zoom draws only what it shows.
- **Off-screen pages.** Pages carry `content-visibility: auto`: those off screen are skipped in layout, painting and hit-testing. Search still scrolls to a match on any page, and text still selects.
- **Scroll.** Turning the page, or the zoom readout changing, does not re-render the marks of every page: each page's layer is memoised, its notes are grouped by page once per change of the notes, and its handlers keep one identity.
- **Two pages.** A book button in the top-right row lays pages out two side by side (1 and 2, then 3 and 4) and back to one. Fit-to-width then fits the pair. The choice is remembered in this browser.

- **Centring after a zoom out** follows Settings, "Centre pages when zoomed out" (on by default). On: a page narrower than the view is centred during the gesture and after it, as pdf.js lays it out. Off: it is never centred; after the settle the point under the pointer stays where the picture showed it, by scrolling where scrolling can and by shifting the page column (`left`) where it cannot. Fitting the page again (Ctrl+0, a resize while fitted) takes the shift off.

## Never

- A scale change in pdf.js at every step of a zoom gesture: each one lays out every page and its text again.
- A blank sheet where a page has not been drawn yet, when its picture can be shown.

- A server whose requests open `index.db` with no connection to it held open.
- A full-resolution canvas of the whole page at every zoom step.
- A canvas cap below a fit-width page on a 2x screen, so that scrolling redraws a detail canvas.
- `Cache-Control: no-store` on a paper's PDF.

## Status

- Met in the code. Timed 2026-11-28 in headless Chromium on the Fornax login node, against the library on `/scratch`, three runs each: page 1 of a 13-page 2.3 MB paper appeared in 2.0 to 4.0 s before and 0.52 to 0.75 s after; of a 46-page 44 MB paper in 0.76 to 4.2 s before and 0.65 to 0.77 s after; with 30 ms added per request, 2.8 to 5.9 s before and 0.96 to 1.06 s after. Larger range pieces (1 MB) were tried and made a far jump slower, so pdf.js's 64 KB default stays.
- Smoothness, timed 2026-11-28 in headless Chromium on the Fornax login node with a software GPU (SwiftShader, so canvases take the GPU path), a 2x screen, 1400 x 900: reading (eight times: scroll one screen in a quarter second, pause 1.5 s), main-thread work inside the scroll windows fell from 2.0 to 2.6 s to 0.29 to 0.33 s on the 44 MB paper and from 1.7 to 1.9 s to 0.26 to 0.28 s on the 2.3 MB paper (6.7 to 7.6 times less); tasks long enough to drop a frame (over 16 ms) fell from 25 to 58 to none. A 1 s scroll drew 43 to 55 frames before (slowest 50 to 283 ms) and 62 frames after (slowest 17 ms). A jump to page 30 of 46 took 0.41 to 0.79 s before and 0.27 to 0.30 s after. A zoom in and out costs as before (0.14 to 0.17 s of main-thread work during the gesture, sharp again after about 0.9 to 1.0 s).
- Tried and dropped: pdf.js 6.5's renderer worker (`GlobalWorkerOptions.rendererSrc`) moved drawing off the main thread but copied every page's drawing commands to it, about as costly; switching pointer hit-testing off while scrolling restyled every text element at each start and stop and doubled the work.
- Pictures, picture zoom and opening at once (2026-11-29): met in the code. Timed in headless Chromium on the Fornax login node (SwiftShader GPU, 1400 x 900), against the library on `/scratch`, old build and new side by side. Opening from the library with 40 ms added per request: something readable is on screen after 75 to 119 ms on the 13-page 2.3 MB paper (before: a blank sheet at 195 ms, the drawn page at 395 ms) and 82 to 106 ms on the 15-page 44 MB paper (before: a blank sheet at 284 ms, the drawn page at 1.1 to 1.3 s, a heavy image that pdf.js still takes that long to draw). Pointing at the paper first brings the drawn page 1 of the small paper from 349 to 259 ms. Eight Ctrl + wheel steps cost 1 to 2 ms of script and 2 to 3 ms of style work, against 18 to 25 ms and 7 to 13 ms before (the rest, about 16 ms, is the browser's own input handling either way); the settled view lands within 1 to 3 pixels of the picture (44 to 46 pixels before the settle measured from the page column). A deep zoom out shows every page in view as its picture where the old build showed white sheets. Scrolling costs the same as before (0.21 to 0.24 s of work over eight bursts on the 44 MB paper, either build). The picture of page 1 stands within 1 pixel of where pdf.js then draws it. Drawing a picture takes 0.1 s for most pages (0.3 s for a page of heavy images); the first background pass drew page 1 of all 518 library papers in about two minutes, 154 MB.
- Left: what remains in a scroll window is mostly each wheel step's hit test and dispatch, the price of the wheel listener that turns Ctrl/Cmd + wheel and pinch into PDF zoom. Not yet timed in the user's browser.

## Where it lives

- `src/paperbank/serve.py` (`send_pdf`, `open_index`, `protocol_version`, `/pages/`, the background pass in `serve_forever`), `src/paperbank/pagepics.py` (`PagePictures`: the queue by urgency, the child), `src/paperbank/pagepics_child.py` (drawing with pymupdf), `web/src/reader/viewer.ts` (`MAX_CANVAS_PIXELS`, `ReadAheadViewer`, `enableHWA`, `setSpread`, the shared worker, `preload`, `showPictures`), `web/src/reader/zoom.ts` (`gestureZoom`), `web/src/reader/Cover.tsx`, `web/src/styles.css` (`.pdfViewer .page`, `.page::before`, `.pb-cover`), `web/src/reader/useViewer.ts` (`ready`), `web/src/reader/PageLayer.tsx` (`memo`), `web/src/reader/ReaderPage.tsx` (wheel and keys into `gestureZoom`, the readout, `byPage`, `handlers`, the book button), `web/src/library/LibraryPage.tsx` (`readSoon`).

## Checks

- `tests/test_notes.py::test_attached_files_and_pdf_ranges` (ranges and cache header), `tests/test_notes.py::test_page_pictures_are_drawn_once_and_kept` (a JPEG kept for good, the paper's other pages drawn behind it, a page past the end refused by name); `cd web && pnpm build`.
