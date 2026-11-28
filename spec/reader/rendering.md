# Reader: smooth pages, one or two at a time

## Demand

- "u need to optimize pdf rendering. it is slow and laggy during scroll and zoom" *(user, 2026-11-28)*
- "also, support 2 pages together mode" *(user, 2026-11-28)*

## Behaviour

- **Loading.** `GET /pdf/<id>` answers byte ranges (`Accept-Ranges: bytes`, 206 with `Content-Range`), so pdf.js draws the first page before the whole file has arrived, and is cached for good (`private, max-age=31536000, immutable`): the bytes of a paper never change, its id is their sha256.
- **Canvas size.** A page's full canvas is capped at 2^23 pixels (pdf.js's default is 2^25). Zoomed past that, pdf.js draws a sharp canvas of the visible part only (its detail canvas, with optimised partial rendering), so text stays crisp while a zoom step redraws a quarter of the pixels.
- **Zoom.** Ctrl/Cmd + wheel steps are gathered into one scale change per animation frame.
- **Scroll.** Turning the page, or the zoom readout changing, does not re-render the marks of every page: each page's layer is memoised, its notes are grouped by page once per change of the notes, and its handlers keep one identity.
- **Two pages.** A book button in the top-right row lays pages out two side by side (1 and 2, then 3 and 4) and back to one. Fit-to-width then fits the pair. The choice is remembered in this browser.

## Never

- A full-resolution canvas of the whole page at every zoom step.
- `Cache-Control: no-store` on a paper's PDF.

## Status

- Met in the code; not yet timed in the user's browser.

## Where it lives

- `src/paperbank/serve.py` (`send_pdf`), `web/src/reader/viewer.ts` (`MAX_CANVAS_PIXELS`, `setSpread`), `web/src/reader/useViewer.ts`, `web/src/reader/PageLayer.tsx` (`memo`), `web/src/reader/ReaderPage.tsx` (wheel, `byPage`, `handlers`, the book button).

## Checks

- `tests/test_notes.py::test_attached_files_and_pdf_ranges` (ranges and cache header); `cd web && pnpm build`.
