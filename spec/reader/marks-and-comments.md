# Reader: marks, notes and the comment box

## Demand

- "there should be an option to not show annotation" *(user, 2026-11-28)*
- "also add erasor feature" *(user, 2026-11-28)*
- "comment delete should be real time as well" *(user, 2026-11-28)*
- "line and highlight they dont go to note part. only dash line square select and line select, and automatically at instant speed show input bar, which, ennter send (shift enter is next line), and send should be instant (optimisitic)" *(user, 2026-11-28)*. Reading: a plain underline or highlight is a mark on the page only; an area framed with the dashed-square tool, and selected words commented on, are notes and appear in the notes lists. For both, the comment box opens the instant the area or comment is chosen.

- "the highlight is overlapping with the word causing the word looks less dark. ideally the highlight color sits underneath the words" *(user, 2026-12-09)*
- "when I draw, there is a lag maybe due to internet, consequently the drawing is like flashing. make it optimisitc" *(user, 2026-12-09)*
- "when try to draw, during drawing (before release a line), the line is hidden (not showing). also, when the line is drawn, it flickers (flashes, some time s dont display) ... I wish a super responsive interaction" *(user, 2026-12-17)*
- "when I draw, the paint is not showing up instantaneously" and "assume there will always be lag thus ur top priority is upload is done in background and on the front end u make sure the response is always first stored locally and displayed at once" *(user, 2026-12-17)*
- "not stable. I want stable solution", "real time update is a must, and must be zero lag", "focus on fixing the pencil tool" *(user, 2026-12-17)*
- "text annotation, allow me to change font size via hot key and move their position by dragging the box (also change the size and shape of the text box)" *(user, 2026-12-11)*
- "the selection node (liek the dash line square) is not showign up both in seelction creation drag stage and the display stage. when a selection is made, allow it to be edited, ie, show 8 nodes by the edge and side to drag. also, the screenshot made by the selection is kind of bad, and is not accurate capture. it needs rather high accuracy and resolution, better under the tool, the text inside selection is noted and cached as well" *(user, 2026-12-18)*
- "I rather want to see the selection box than the round icon showing the selection" *(user, 2026-12-18)*; asked, the user chose: every pinned comment shows the dashed box of the area its picture covers, no round icon.

## Behaviour

- **Marks sit under the words.** The layer of highlights, underlines and areas blends with the page as a whole (multiply on a light page, screen on a dark one), so a highlighted word stays as dark as it is unmarked.
- **The pen line follows the pen with nothing in its way.** The line being drawn is painted on its own canvas over the window (`web/src/reader/pen.ts`), one segment per pointer sample, straight from the pointer's raw samples (`pointerrawupdate` where the browser has it, else `pointermove` with its coalesced samples). No React render, no layout and no repaint of the page happens while the pen moves; the canvas asks for the browser's low-latency path (`desynchronized`). When the pen lifts, the stroke becomes a note and the canvas is wiped in the same frame, so the line never leaves the screen.
- **The pen has the page's thread to itself.** While the pen is down, and for 0.4 s after it lifts, pdf.js draws no page (a page being drawn stops at its next step and goes on afterwards), and notes lists, server answers and pictures wait until the pen is up. A page whose notes did not change is not drawn again when another page's notes do.
- **Marks never leave the page.** pdf.js empties a page before drawing it again (after a zoom, or when a page comes back into its cache); the marks and the drawing surface are put back in the same turn, before the browser paints.
- Pressing with the pen, the area tool or the eraser starts no text selection (the surface is unselectable, the press is cancelled and any selection is cleared). A cancelled or lost pointer keeps the stroke drawn so far.
- **Local first, always.** Every change the reader makes to a mark (a new highlight, underline, pen stroke, area, pin or words on the page; a comment's text; a moved, reshaped or resized mark; an erased stroke; a deletion) is written to this browser's store (`localStorage`, key `paperbank.outbox`) and shown in the same frame. The outbox sends the changes to the server in the background, one at a time and in order, and nothing on the page waits for an answer. A change that cannot be sent (no connection, a server error) stays stored, survives a reload, and is tried again after 1 s, 2 s, 4 s, up to every 15 s, and at once when the browser comes back online. Only a change the server refuses (a 4xx answer) is dropped. Waiting changes to the same note are merged, and a note deleted before it was ever sent is never sent.
- **One id from the first frame.** The reader makes each new note's id itself (12 hex digits) and sends it with the note; the server keeps it, and a note sent twice is stored once. So a mark is never swapped for a server copy.
- **Pen strokes never blink.** The first stroke is a note at once; later strokes on the same page in the same colour join it until the pen has rested 1.4 s, counted from the moment the pen lifts and never while it is down. The server's list never undoes what the reader did: changes still waiting, and changes sent after the list was asked for, are applied on top of it.
- **Pictures come last.** The picture of an area, pin or drawing is taken after the frame showing it is painted and the page has a free moment, encoded off the page's thread, shown from the browser, and sent after its note (`PATCH /api/notes/<id>` with `shot`). A picture not yet sent is lost by a reload; the note is kept without one.
- **Pictures are drawn from the PDF.** An area's picture is exactly its frame, drawn by pdf.js on a canvas of its own at 4 pixels per PDF point (288 dpi) whatever the zoom, less only past 3600 pixels on a side or 7 million in all (`web/src/reader/shot.ts`); pen strokes are drawn on top. The picture no longer copies the screen's canvas with a margin around the frame (*superseded*: the screen's canvas, 1.2 % margin, at most 1400 pixels wide). It is shown in the notes lists and is reloaded when the frame changes.
- **An area keeps its words.** The words inside an area's frame are read from the page's text layer when the frame is made or changed (a letter counts when its centre is inside, in reading order, a word broken by a hyphen at a line's end made whole; at most 20 000 characters; `web/src/reader/textIn.ts`) and kept as the note's quote, so they are searched with the notes and are the picture's alternative text. An area made before this, when first chosen, gets its words and a new picture.
- **Areas are dashed frames.** While an area is being framed and after it is made, it is drawn as a dashed frame (1.5 px; 2 px when selected) in its colour brought towards the ink, so a pale marker still shows, over a faint fill of its colour (`web/src/reader/AreaMark.tsx`). A new area is selected the moment it is made. A selected frame has eight square handles, on its corners and the middles of its sides: dragging one changes the frame; with the plain cursor, dragging inside the frame moves it. Its words and picture follow the new frame. (*superseded*: a solid outline drawn under the words, which hid behind the page's blend.)
- **A pinned comment is a frame too.** A comment pinned at a point is drawn as the dashed frame of the strip its picture shows (40 % of the page wide, 10 % high, around the point), not a round icon, and is selected, moved and reshaped as an area is; reshaping it keeps the box (`anchor.box`) beside its point.

- **Marks and notes.** The notes panel and the Notes page list a note when it is an area, a pinned comment, or a highlight/underline that carries a comment or replies. A plain highlight, underline, pen stroke or word written on the page is drawn on the page and listed nowhere. Clicking such a mark selects it (Delete removes it) but does not open the notes panel.
- **Show or hide marks.** An eye button in the reader's top-right row hides every mark on every page and shows them again. While hidden, clicking the page selects nothing. The choice is remembered in this browser.
- **Instant comment box.** Framing an area, or choosing Comment (or C) on selected words, shows the mark and the comment box in the same frame: the note is created locally first, the server's copy replaces it when it answers, and its picture is taken after the frame showing the box has been painted.
- **Sending.** Enter sends; Shift+Enter starts a new line; Esc leaves the mark without a comment; a press elsewhere keeps what was typed. The comment shows at once; the server write follows.
- If the server refuses the new note (a 4xx answer), the local one disappears.
- **Deleting is instant too.** Delete (the key, or the bin in a note) takes the note off the page and out of the lists at once; the server write follows, and a note that is still being created is deleted once it exists. Restore and replies behave the same; a reply box sends on Enter, Shift+Enter starts a new line.
- **Words on the page: size, place and shape.** Ctrl+] (or Ctrl+Shift+>) makes the words larger and Ctrl+[ (or Ctrl+Shift+<) smaller, by 12 % a step, between 0.6 % and 8 % of the page height; Cmd on a Mac. It acts on the box being written and on a selected box of words. A selected box shows a frame with eight handles: dragging inside the frame moves the box, dragging a handle changes its width and height (the words wrap to the new width; the box never gets shorter than its words). The change shows at once and is saved when the drag ends.
- **Eraser.** The eraser tool (E, between Draw and Mark an area) removes whatever mark it is pressed or dragged over: a highlight, underline, area, pin or words on the page goes whole; on a pen drawing of several strokes only the stroke under it goes. Erased notes are deleted like any other (restorable from the Notes page's deleted view). With marks hidden it erases nothing.

## Never

- A mark, or a change to one, that appears only after the server has answered.
- A picture, an upload or a notes list that delays a frame while the pen is down.
- A highlight or underline without a comment as a card in the notes lists.
- A comment box that waits for the server before it appears.
- Ctrl+Enter as the only way to send from the reader's comment box.

## Status

- Met in the code; not yet looked at in a browser by the user.
- Pinned comments (the pin tool) are kept in the lists; the demand named only areas and selected words. *(from code)*

## Where it lives

- `web/src/reader/AreaMark.tsx` (frames and handles), `web/src/reader/shot.ts` (pictures from the PDF), `web/src/reader/textIn.ts` (the words in a frame), `web/src/reader/geometry.ts` (`areaBox`, `aroundPoint`), `web/src/notes/outbox.ts` (the stored queue, `over`), `src/paperbank/notes/db.py` (`create` with a given id, `set_shot`), `web/src/reader/ReaderPage.tsx` (`draft`, `picture`, `reanchor`, `removeNote`, `onStroke`, `onErase`, `onComposed`, the eye button), `web/src/reader/Toolbar.tsx`, `web/src/reader/geometry.ts` (`hitPath`), `web/src/notes/NoteDetail.tsx` (`remove`, `restore`, `sendReply`), `web/src/reader/PageLayer.tsx` (`marksShown`), `web/src/reader/Composer.tsx`, `web/src/reader/TextMark.tsx` (frame, handles, `textSizeStep`), `web/src/notes/MarkdownEditor.tsx` (`enterSends`), `web/src/notes/NoteCard.tsx` (`isComment`), `web/src/notes/NotesPage.tsx`.

## Checks

- Areas, looked at in the desktop app on 2026-12-18 (920 x 620, scale 2): the dashed frame shows while dragging and after; the new frame has its eight handles; dragging the right handle 145 px left saved the narrower box, its words cut at the new edge and a new picture 612 x 178 pixels (998 x 178 before); the words of a frame over the first lines of a column were kept whole.
- `cd web && pnpm build`; `pytest -q tests/test_notes.py` (a reader-made id is kept, a repeat changes nothing, a picture can follow its note).
- Looked at in headless Chromium on 2026-12-17 against a one-paper library: with every request held 1.5 s, six strokes and one erasure showed in the frame they were made and the count of strokes on the page never fell; with every write held 6 s the marks showed at once; with the connection cut a stroke survived a reload and was sent when the connection returned. With the new pen canvas: a stroke started 160 ms after a scroll, while pdf.js was drawing pages, was drawn 0.1 ms (median; 0.4 ms worst) after each pointer sample; the picture of the page mid-stroke and after the pen lifted were the same; after two zooms the marks layer was missing in no frame. Not looked at in Safari or with a pen on a tablet.
