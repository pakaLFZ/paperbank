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
- "the right panel, when opened, top should not overlap the top row" *(user, 2026-12-18)*
- "left panel should be redesigned like right panel, with no round corner. also, remove the animation for left and right panel. left panel, instead of showing pages, should show the pdf structure (like title, subtitle, with expanable clicks) for navigation instead" *(user, 2026-12-18)*
- "left panel, each section row's rigth side, mark page no as well" *(user, 2026-12-18)*
- "add smooth animation to left panel when a collasped opens or closes" *(user, 2026-12-18)*
- "add more tools when in the text box mode with animation of tool list expanding, so that I have larger or smaller font option" *(user, 2026-12-18)*
- "right panel, each card's edge is a bit unclear" *(user, 2026-12-18)*
- "the right panel card should be more compact (same compactnes as the top title) and remove close, replace by delete and delete dont show unless hover", "delete should also have confirmation" *(user, 2026-12-18)*
- "I guess might be network lag but for things like paper title should always be cached as pdf is there paper title must also be stored temporally as well" *(user, 2026-12-19)*
- "make delete confirmation as the check grows to the left with a button group border, with the original delete button been cross which bascially means cancel delete. also when I click elsewhere, I cancel the selection of a comment card." *(user, 2026-12-18)*

## Behaviour

- Opening or closing either panel leaves the PDF exactly where it was: same left edge, same width, same scroll position. The panels lie over the page.
- **Top bar.** 40 px high, matte frosted glass (`.matte`: the canvas colour at 70 %, a 22 px blur, little saturation, a hairline below). The page scrolls under it from the top of the window and reads through it as soft colour. Its buttons are 32 px, 4 px from the top.
- **The tools are in the top-right row.** From the left: the zoom readout, Select, the plain cursor, lit when no other tool is on *("Add a default cursor ... to the left of the highlighter tool", user, 2026-12-28)*, which a second click on the chosen tool, Escape or V brings back; the six annotation tools (highlight, underline, draw, erase, write on the page, pin a comment), the marker colour, a thin line, Mark an area and Copy side by side *("drag annotation and copy share the same group thus no divider between them", user, 2026-12-28)*, a three-dot button, and the notes toggle in the corner. Nothing floats at the foot of the page (*superseded*: the tool bar as a glass pill at the foot's centre).
- **Word sizes beside the text tool.** While "Write on the page" is chosen, two buttons slide out to its right (200 ms, their width and opacity): smaller words and larger words, each one step of 12 % (the same steps as Ctrl+[ and Ctrl+]). A press keeps the box being written open and focused; it resizes that box, or else the selected box of words, and the next box starts at the new size (kept in this browser, `paperbank.textSize`). Choosing another tool slides them back in (`TextSizes` in `web/src/reader/Toolbar.tsx`).
- **The chosen tool is marked quietly**: a soft grey fill (ink at 10 %, against 5.5 % under the pointer) with its icon in full ink, where the other tools' icons are muted (*superseded*: a solid ink square with a white icon).
- **The three-dot button opens a menu** of what used to be the top-right buttons, one row each, its icon beside its words: Hide marks / Show marks, Two pages / One page, Find in this paper (Ctrl F), Cite (its own menu opens to the left of the row), Download PDF with my marks, Download notes as Markdown, Download original PDF, Print, Settings, Dark theme / Light theme. A row closes the menu, except Cite. The notes toggle stays a button in the corner, as the 2026-11-28 demand asks.
- **The panes lie under the top row.** Both panes are one sheet of glass: flush with the window's edge, square corners, from the foot of the 40 px top row to the window's foot (`Pane` in `web/src/reader/Panels.tsx`). The top row runs the whole width over both and is never covered; its buttons stand where they stand with the panes shut. The left pane is `--rail-w` wide, the right `--panel-w` + 12 px. (*superseded*: the notes panel running the full height with the buttons in its header slot; the contents panel as a floating card with round corners.)
- **The panes open and close at once**, with no slide or fade.
- **The contents pane is the paper's structure** (`web/src/reader/Contents.tsx`, `structure.ts`). The paper's title is the first row and stands open over its sections; a row with parts under it has an arrow that opens and closes them; pressing a row goes there; each row's page number stands at its right in faint figures. Parts slide open and shut (200 ms, their height and opacity; the arrow turns with them; none with reduced motion). The structure is the PDF's own outline when it has three rows or more (an outline whose one top row is the paper itself is shown from the row below it); otherwise it is found in the text by paperbank's own rule: a short line numbered as the next section in its series (I, II, III; A, B, C under each; 1, 2, 3 under a letter; 2.1, 2.2), or a usual section name (Abstract, Introduction, Methods, Results, Conclusion, Acknowledgements, References and the like), or a line set clearly larger than the body text after page 1; a heading run into its paragraph ends at its own full stop; a heading on two lines is joined; running heads are dropped; nothing after the references is a heading; a paper's own table of contents is dropped when the numbering starts again. It is read once per paper, the first time the pane opens. Looked at on twelve library papers (2026-12-18): the sections of nine journal papers and reviews read as their authors numbered them; two lecture handouts gave a few large lines. (*superseded*: a list of page numbers when the PDF had no outline.)
- **Note cards are compact and edged.** In the notes pane a card is set as tightly as the top row (12 px padding, 14 px quote, 12.5 px reference, 28 px buttons) and every card, open or shut, has a hairline edge (`--color-line`) over its lift, here and on the Notes page.
- **An open card closes with a press elsewhere**: anywhere outside it but on the page, which decides for itself (a press on a mark chooses that mark, a press on bare paper chooses nothing), and Escape closes it too. It has no Close button (the Notes page's side panel keeps its own).
- **Delete asks in place.** The bin shows only while the pointer is over the open card (or it has keyboard focus). Pressed, it becomes a pair in a hairline border: a check, in the danger colour, grows out to its left (160 ms) and deletes; the bin turns into a cross that keeps the note. A press anywhere else, or Escape, keeps it too (`web/src/ui/ConfirmDelete.tsx`).
- **The paper's name never runs under the buttons.** The top row is one line: the back and contents buttons and the paper's label and title on the left, the buttons on the right at their full width; a name too long for the space between ends in an ellipsis.
- **The title shows at once.** Every paper's short name and title, once seen in a Library answer, a Topics row opened or the reader, are kept in this browser (localStorage `paperbank.titles`, the newest 600), so the top row, the contents pane's first row and the window's title show them the moment a paper opens, before the server answers; the server's answer replaces them when it comes (`web/src/reader/paperTitles.ts`). A reader address may carry a short id: the kept title is found by its prefix. Checked 2026-12-19 in headless Chromium with `/api/paper/` refused: the title stood in the top row and the window title.
- **Find shows where it is.** The find bar (Ctrl+F) shows "3 of 17" beside the words (the place shown and how many places pdf.js found in the whole paper), counting up as pdf.js reads the pages; Enter and Shift+Enter step it on and back. Words found nowhere show "No matches" in the danger colour; an empty field shows nothing.

- **Erasing.** The eraser's button keeps the eraser icon; over the page the pointer is an empty circle (20 px, dark ring on a white halo) whose centre is the pointer's tip.
- **No ring after a click.** A button pressed with the mouse draws no focus ring, also when a tool's letter is pressed afterwards; the ring is drawn only while the keyboard moves focus (Tab, arrows; `web/src/ui/inputMode.ts`, `<html data-input>`).
- **Tooltips leave with the pointer.** A tooltip closes when its button is pressed or the pointer leaves it, though the pressed button keeps focus; focus opens one only from the keyboard (`web/src/ui/Tip.tsx`).

## Never

- A page that slides or narrows to make room for a panel.
- A toggle that moves, or a second copy of the toggle inside the panel at another position.

## Status

- Met in the code; not yet looked at in a browser by the user.

## Where it lives

- `web/src/reader/Panels.tsx` (`Pane`, `PaperNotes`), `web/src/reader/Contents.tsx` and `structure.ts` (the contents tree), `web/src/notes/NoteCard.tsx` and `NoteDetail.tsx` (compact cards), `web/src/ui/ConfirmDelete.tsx`, `web/src/reader/ReaderPage.tsx` (the scroll container, the top bar and its rows), `web/src/reader/Toolbar.tsx` (the tools in the row), `web/src/reader/MoreMenu.tsx` (the three-dot menu), `web/src/ui/CiteButton.tsx` (`row`), `web/src/ui/controls.tsx` (`MENU_ROW`), `web/src/styles.css` (`.matte`).

## Checks

- `cd web && pnpm build` (type check and build).
- Tools and menu, looked at in headless Chromium on 2026-12-18 at 1400 x 900 and 744 x 1133: the tools and the colour stand 288 px wide left of the three-dot button; with the notes panel open they lie inside its header slot (the first tool at 1032, the panel's edge at 1028); the menu lists the ten rows; Cite opens its menu to the left with the reference and the three copy rows; Two pages lays the pages out in pairs.- Find, looked at in headless Chromium on 2026-12-17: "pore" showed 1 of 373, Enter 2 and 3 of 373, Shift+Enter 2 of 373; "zzqxv" showed No matches; an empty field showed nothing.
- Looked at in headless Chromium on 2026-12-17 with a 150-character title at widths 1440, 1000 and 744: the name ends in an ellipsis before the first button.
