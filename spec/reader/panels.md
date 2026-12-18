# Reader: the contents and notes panels

## Demand

- "right right panel button should be like cavitas design, that is, when the right panel is opened, the buttons do not change position and be inside right panel" *(user, 2026-11-28)*
- "also left and right panel open does not change page position as if left and right panels are floating" *(user, 2026-11-28)*
- "make top panel thinner and matt glass effect for page see through" *(user, 2026-11-28)*
- "the top row, when the file name is long, it overlaps with the buttons." *(user, 2026-12-17)*
- "current find (ctrl + F) I cannot see how many items found and which item we are at now" *(user, 2026-12-17)*
- "move the tool bar to the top right, with a 3 dot button to accommotate for the current top right buttons." *(user, 2026-12-18)*
- "for top right button, for the selected option, consider use a less contrast, quieter design" *(user, 2026-12-18)*
- "also remove the select tool as thats just the cursor" *(user, 2026-12-18)*
- "erasor icon is still erasor, but cursor change to an empty circle with the centre of circle as the cursor tip" *(user, 2026-12-18)*
- "when I, say selected pen, a black bordered stuff is around the button ... can we block this feature? tool's tooltip dont disappear unless I click elsewhere" *(user, 2026-12-18)*

## Behaviour

- Opening or closing either panel leaves the PDF exactly where it was: same left edge, same width, same scroll position. The panels lie over the page.
- **Top bar.** 40 px high, matte frosted glass (`.matte`: the canvas colour at 70 %, a 22 px blur, little saturation, a hairline below). The page scrolls under it from the top of the window and reads through it as soft colour. Its buttons are 32 px, 4 px from the top.
- **The tools are in the top-right row.** From the left: the zoom readout, the seven tools (highlight, underline, draw, erase, mark an area, write on the page, pin a comment; Select has no button: it is the plain cursor, which a second click on the chosen tool, Escape or V brings back), the marker colour, a three-dot button, and the notes toggle in the corner. Nothing floats at the foot of the page (*superseded*: the tool bar as a glass pill at the foot's centre).
- **The chosen tool is marked quietly**: a soft grey fill (ink at 10 %, against 5.5 % under the pointer) with its icon in full ink, where the other tools' icons are muted (*superseded*: a solid ink square with a white icon).
- **The three-dot button opens a menu** of what used to be the top-right buttons, one row each, its icon beside its words: Hide marks / Show marks, Two pages / One page, Find in this paper (Ctrl F), Cite (its own menu opens to the left of the row), Download PDF with my marks, Download notes as Markdown, Download original PDF, Print, Settings, Dark theme / Light theme. A row closes the menu, except Cite. The notes toggle stays a button in the corner, as the 2026-11-28 demand asks.
- The reader's top-right buttons stand at the same pixels whether the notes panel is open or shut. The open notes panel runs the full height of the window's right edge, `--panel-w` + 12 px wide, so the buttons sit inside its 40 px header slot; the top bar stops at the panel's edge; the notes list scrolls below the slot and never under the buttons.
- **The paper's name never runs under the buttons.** The top row is one line: the back and contents buttons and the paper's label and title on the left, the buttons on the right at their full width; a name too long for the space between ends in an ellipsis.
- **Find shows where it is.** The find bar (Ctrl+F) shows "3 of 17" beside the words (the place shown and how many places pdf.js found in the whole paper), counting up as pdf.js reads the pages; Enter and Shift+Enter step it on and back. Words found nowhere show "No matches" in the danger colour; an empty field shows nothing.
- The contents panel (left) floats below the top bar.

- **Erasing.** The eraser's button keeps the eraser icon; over the page the pointer is an empty circle (20 px, dark ring on a white halo) whose centre is the pointer's tip.
- **No ring after a click.** A button pressed with the mouse draws no focus ring, also when a tool's letter is pressed afterwards; the ring is drawn only while the keyboard moves focus (Tab, arrows; `web/src/ui/inputMode.ts`, `<html data-input>`).
- **Tooltips leave with the pointer.** A tooltip closes when its button is pressed or the pointer leaves it, though the pressed button keeps focus; focus opens one only from the keyboard (`web/src/ui/Tip.tsx`).

## Never

- A page that slides or narrows to make room for a panel.
- A toggle that moves, or a second copy of the toggle inside the panel at another position.

## Status

- Met in the code; not yet looked at in a browser by the user.

## Where it lives

- `web/src/reader/Panels.tsx` (`Pane`), `web/src/reader/ReaderPage.tsx` (the scroll container, the top bar and its rows), `web/src/reader/Toolbar.tsx` (the tools in the row), `web/src/reader/MoreMenu.tsx` (the three-dot menu), `web/src/ui/CiteButton.tsx` (`row`), `web/src/ui/controls.tsx` (`MENU_ROW`), `web/src/styles.css` (`.matte`).

## Checks

- `cd web && pnpm build` (type check and build).
- Tools and menu, looked at in headless Chromium on 2026-12-18 at 1400 x 900 and 744 x 1133: the tools and the colour stand 288 px wide left of the three-dot button; with the notes panel open they lie inside its header slot (the first tool at 1032, the panel's edge at 1028); the menu lists the ten rows; Cite opens its menu to the left with the reference and the three copy rows; Two pages lays the pages out in pairs.- Find, looked at in headless Chromium on 2026-12-17: "pore" showed 1 of 373, Enter 2 and 3 of 373, Shift+Enter 2 of 373; "zzqxv" showed No matches; an empty field showed nothing.
- Looked at in headless Chromium on 2026-12-17 with a 150-character title at widths 1440, 1000 and 744: the name ends in an ellipsis before the first button.
