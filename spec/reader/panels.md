# Reader: the contents and notes panels

## Demand

- "right right panel button should be like cavitas design, that is, when the right panel is opened, the buttons do not change position and be inside right panel" *(user, 2026-11-28)*
- "also left and right panel open does not change page position as if left and right panels are floating" *(user, 2026-11-28)*
- "make top panel thinner and matt glass effect for page see through" *(user, 2026-11-28)*

## Behaviour

- Opening or closing either panel leaves the PDF exactly where it was: same left edge, same width, same scroll position. The panels lie over the page.
- **Top bar.** 40 px high, matte frosted glass (`.matte`: the canvas colour at 70 %, a 22 px blur, little saturation, a hairline below). The page scrolls under it from the top of the window and reads through it as soft colour. Its buttons are 32 px, 4 px from the top.
- The reader's top-right buttons (zoom readout, show/hide marks, two pages, find, download, theme, notes) stand at the same pixels whether the notes panel is open or shut. The open notes panel runs the full height of the window's right edge, `--panel-w` + 12 px wide, so the buttons sit inside its 40 px header slot; the top bar stops at the panel's edge; the notes list scrolls below the slot and never under the buttons.
- The contents panel (left) floats below the top bar.

## Never

- A page that slides or narrows to make room for a panel.
- A toggle that moves, or a second copy of the toggle inside the panel at another position.

## Status

- Met in the code; not yet looked at in a browser by the user.

## Where it lives

- `web/src/reader/Panels.tsx` (`Pane`), `web/src/reader/ReaderPage.tsx` (the scroll container, the top bar and its rows), `web/src/styles.css` (`.matte`).

## Checks

- `cd web && pnpm build` (type check and build). No browser test yet.
