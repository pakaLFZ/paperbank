# Reader: marks, notes and the comment box

## Demand

- "there should be an option to not show annotation" *(user, 2026-11-28)*
- "also add erasor feature" *(user, 2026-11-28)*
- "comment delete should be real time as well" *(user, 2026-11-28)*
- "line and highlight they dont go to note part. only dash line square select and line select, and automatically at instant speed show input bar, which, ennter send (shift enter is next line), and send should be instant (optimisitic)" *(user, 2026-11-28)*. Reading: a plain underline or highlight is a mark on the page only; an area framed with the dashed-square tool, and selected words commented on, are notes and appear in the notes lists. For both, the comment box opens the instant the area or comment is chosen.

- "the highlight is overlapping with the word causing the word looks less dark. ideally the highlight color sits underneath the words" *(user, 2026-12-09)*
- "when I draw, there is a lag maybe due to internet, consequently the drawing is like flashing. make it optimisitc" *(user, 2026-12-09)*
- "when try to draw, during drawing (before release a line), the line is hidden (not showing). also, when the line is drawn, it flickers (flashes, some time s dont display) ... I wish a super responsive interaction" *(user, 2026-12-17)*
- "text annotation, allow me to change font size via hot key and move their position by dragging the box (also change the size and shape of the text box)" *(user, 2026-12-11)*

## Behaviour

- **Marks sit under the words.** The layer of highlights, underlines and areas blends with the page as a whole (multiply on a light page, screen on a dark one), so a highlighted word stays as dark as it is unmarked.
- **The pen line follows the pen.** While the pen is down, every pointer sample (coalesced ones included) goes straight into the line on the page, with no React render in between. Pressing with the pen, the area tool or the eraser starts no text selection (the surface is unselectable, the press is cancelled and any selection is cleared), so pdf.js does not redraw a selection on every move. A cancelled or lost pointer keeps the stroke drawn so far.
- **Pen strokes never blink.** Strokes collect into one drawing until the pen rests 1.4 s, then become a local note in the same frame; the server's copy replaces it when it answers. A stroke on another page closes the current drawing and starts a new one. A notes list fetched before a local change (a new note, an erased stroke, a deletion) does not undo it on the page.

- **Marks and notes.** The notes panel and the Notes page list a note when it is an area, a pinned comment, or a highlight/underline that carries a comment or replies. A plain highlight, underline, pen stroke or word written on the page is drawn on the page and listed nowhere. Clicking such a mark selects it (Delete removes it) but does not open the notes panel.
- **Show or hide marks.** An eye button in the reader's top-right row hides every mark on every page and shows them again. While hidden, clicking the page selects nothing. The choice is remembered in this browser.
- **Instant comment box.** Framing an area, or choosing Comment (or C) on selected words, shows the mark and the comment box in the same frame: the note is created locally first, the server's copy replaces it when it answers, and its picture is taken after the frame showing the box has been painted.
- **Sending.** Enter sends; Shift+Enter starts a new line; Esc leaves the mark without a comment; a press elsewhere keeps what was typed. The comment shows at once; the server write follows.
- If the server refuses the new note, the local one disappears.
- **Deleting is instant too.** Delete (the key, or the bin in a note) takes the note off the page and out of the lists at once; the server write follows, and a note that is still being created is deleted once it exists. Restore and replies behave the same; a reply box sends on Enter, Shift+Enter starts a new line.
- **Words on the page: size, place and shape.** Ctrl+] (or Ctrl+Shift+>) makes the words larger and Ctrl+[ (or Ctrl+Shift+<) smaller, by 12 % a step, between 0.6 % and 8 % of the page height; Cmd on a Mac. It acts on the box being written and on a selected box of words. A selected box shows a frame with eight handles: dragging inside the frame moves the box, dragging a handle changes its width and height (the words wrap to the new width; the box never gets shorter than its words). The change shows at once and is saved when the drag ends.
- **Eraser.** The eraser tool (E, between Draw and Mark an area) removes whatever mark it is pressed or dragged over: a highlight, underline, area, pin or words on the page goes whole; on a pen drawing of several strokes only the stroke under it goes. Erased notes are deleted like any other (restorable from the Notes page's deleted view). With marks hidden it erases nothing.

## Never

- A highlight or underline without a comment as a card in the notes lists.
- A comment box that waits for the server before it appears.
- Ctrl+Enter as the only way to send from the reader's comment box.

## Status

- Met in the code; not yet looked at in a browser by the user.
- Pinned comments (the pin tool) are kept in the lists; the demand named only areas and selected words. *(from code)*

## Where it lives

- `web/src/reader/ReaderPage.tsx` (`draft`, `serverId`, `removeNote`, `onErase`, `onComposed`, the eye button), `web/src/reader/Toolbar.tsx`, `web/src/reader/geometry.ts` (`hitPath`), `web/src/notes/NoteDetail.tsx` (`remove`, `restore`, `sendReply`), `web/src/reader/PageLayer.tsx` (`marksShown`), `web/src/reader/Composer.tsx`, `web/src/reader/TextMark.tsx` (frame, handles, `textSizeStep`), `web/src/notes/MarkdownEditor.tsx` (`enterSends`), `web/src/notes/NoteCard.tsx` (`isComment`), `web/src/notes/NotesPage.tsx`.

## Checks

- `cd web && pnpm build`. No browser test yet.
