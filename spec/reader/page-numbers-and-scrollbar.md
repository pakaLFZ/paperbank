# Reader: page numbers and scrollbars

## Demand

- "check folio's design of page number display (left, big, and fade hide if not enough space) and scroll bar. apply it to paperbank." *(user, 2026-12-18)*: folio's page column (its `spec/chrome/floating-chrome.md`, 2026-12-13) floats each page's number left of the page in big faint digits that take no room and fade out where there is no room, and draws its own capsule scrollbar just right of the page; the reader takes both.

## Behaviour

- **The page number floats** left of each page, outside it, 16 px from its left edge: the page's number in the PDF, 36 px mono, medium weight, faint ink. It is drawn by the reader, never part of the page, so it does not zoom, print or export, and it takes no room: the pages are centred as if it were not there.
- It sits at the page's bottom edge; while that edge is below the view, it stays at the view's foot (the scroller's bottom padding, clear of the tool bar) within the page's own height, so as the page scrolls up it follows the page.
- When the space left of the page is narrower than the number and its 16 px gap, it fades out over 200 ms, and back in when there is room. That space runs to the window's left edge, to the open contents pane, or, for the right page of a pair (two pages side by side), to the left page, so the right page's number shows only when the pair stands far enough apart.
- During a zoom gesture (the pages scaled as one picture) the numbers fade out, and come back at their new places once pdf.js has taken the scale.
- **The scrollbar is drawn, not native.** The scroller's own scrollbar is hidden, since it would run under the top row and the notes pane. An 8 px capsule thumb (at least 40 px long) on a colourless track stands 10 px right of the pages, held inside the view (left of the open notes pane) while a zoomed page runs past it; the track runs from below the top row (48 px) to above the tool bar (72 px from the foot). While the pages are wider than the view, a horizontal one runs above the tool bar. Drag a thumb to scroll; press the track to jump there. The thumb is ink at 25 % opacity, 40 % under the pointer.

## Never

- A page number that pushes the page off centre, or stays drawn where it has no room.
- A scrollbar under the top row, the tool bar or the notes pane.

## Status

- Built 2026-12-18 and type-checked (`pnpm build`); not yet seen in a browser.

## Where it lives

- `web/src/reader/PageChrome.tsx` (`PageNumbers`, `Scrollbars`, the page boxes measured at pdf.js's layout), `web/src/reader/ReaderPage.tsx` (the numbers inside the scroller, the bars beside it), `web/src/styles.css` (`.pb-scroller` hides the native scrollbar).

## Checks

- `cd web && pnpm build`.
