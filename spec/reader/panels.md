# Reader: the contents and notes panels

## Demand

- "right right panel button should be like cavitas design, that is, when the right panel is opened, the buttons do not change position and be inside right panel" *(user, 2026-11-28)*
- "also left and right panel open does not change page position as if left and right panels are floating" *(user, 2026-11-28)*

## Behaviour

- Opening or closing either panel leaves the PDF exactly where it was: same left edge, same width, same scroll position. The panels lie over the page.
- The reader's top-right buttons (zoom readout, show/hide marks, find, download, theme, notes) stand at the same pixels whether the notes panel is open or shut. The open notes panel reaches up to that corner (4 px from the window's top and right edges), so the buttons sit inside its header slot; the notes list scrolls below that slot and never under the buttons.
- The open notes panel's left edge is where it was before this change (`--panel-w` + 12 px from the right edge).
- The contents panel (left) floats below the top-left row, as before.

## Never

- A page that slides or narrows to make room for a panel.
- A toggle that moves, or a second copy of the toggle inside the panel at another position.

## Status

- Met in the code; not yet looked at in a browser by the user.

## Where it lives

- `web/src/reader/Panels.tsx` (`Pane`), `web/src/reader/ReaderPage.tsx` (the scroll container and the top-right row).

## Checks

- `cd web && pnpm build` (type check and build). No browser test yet.
