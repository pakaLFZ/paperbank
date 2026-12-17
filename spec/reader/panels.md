# Reader: the contents and notes panels

## Demand

- "right right panel button should be like cavitas design, that is, when the right panel is opened, the buttons do not change position and be inside right panel" *(user, 2026-11-28)*
- "also left and right panel open does not change page position as if left and right panels are floating" *(user, 2026-11-28)*
- "make top panel thinner and matt glass effect for page see through" *(user, 2026-11-28)*
- "the top row, when the file name is long, it overlaps with the buttons." *(user, 2026-12-17)*
- "current find (ctrl + F) I cannot see how many items found and which item we are at now" *(user, 2026-12-17)*

## Behaviour

- Opening or closing either panel leaves the PDF exactly where it was: same left edge, same width, same scroll position. The panels lie over the page.
- **Top bar.** 40 px high, matte frosted glass (`.matte`: the canvas colour at 70 %, a 22 px blur, little saturation, a hairline below). The page scrolls under it from the top of the window and reads through it as soft colour. Its buttons are 32 px, 4 px from the top.
- The reader's top-right buttons (zoom readout, show/hide marks, two pages, find, download, theme, notes) stand at the same pixels whether the notes panel is open or shut. The open notes panel runs the full height of the window's right edge, `--panel-w` + 12 px wide, so the buttons sit inside its 40 px header slot; the top bar stops at the panel's edge; the notes list scrolls below the slot and never under the buttons.
- **The paper's name never runs under the buttons.** The top row is one line: the back and contents buttons and the paper's label and title on the left, the buttons on the right at their full width; a name too long for the space between ends in an ellipsis.
- **Find shows where it is.** The find bar (Ctrl+F) shows "3 of 17" beside the words (the place shown and how many places pdf.js found in the whole paper), counting up as pdf.js reads the pages; Enter and Shift+Enter step it on and back. Words found nowhere show "No matches" in the danger colour; an empty field shows nothing.
- The contents panel (left) floats below the top bar.

## Never

- A page that slides or narrows to make room for a panel.
- A toggle that moves, or a second copy of the toggle inside the panel at another position.

## Status

- Met in the code; not yet looked at in a browser by the user.

## Where it lives

- `web/src/reader/Panels.tsx` (`Pane`), `web/src/reader/ReaderPage.tsx` (the scroll container, the top bar and its rows), `web/src/styles.css` (`.matte`).

## Checks

- `cd web && pnpm build` (type check and build).
- Find, looked at in headless Chromium on 2026-12-17: "pore" showed 1 of 373, Enter 2 and 3 of 373, Shift+Enter 2 of 373; "zzqxv" showed No matches; an empty field showed nothing.
- Looked at in headless Chromium on 2026-12-17 with a 150-character title at widths 1440, 1000 and 744: the name ends in an ellipsis before the first button.
