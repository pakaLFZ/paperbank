# Reader: page numbers and the scrollbar

## Demand

- "check folio's design of page number display (left, big, and fade hide if not enough space) and scroll bar. apply it to paperbank." *(user, 2026-12-18)*: folio's page column (its `spec/chrome/floating-chrome.md`, 2026-12-13) floats each page's number left of the page in big faint digits that take no room and fade out where there is no room, and draws its own capsule scrollbar just right of the page; the reader takes both.
- "the left side page number to be just above the bottom edge, not including the bottom tool bar." *(user, 2026-12-18)*: the number rests just above the window's bottom edge, not above the tool bar's row (the tool bar has left the foot, `panels.md`).
- "when zooming they dont seems to be real time movement and the overlay has a lag." *(user, 2026-12-18)*: the numbers and the scrollbar move with the pages at every step of a zoom, in the same frame.
- "also I see like horizonal scroll bar when the page number are hidden, which is bad" *(user, 2026-12-18)*: a zoom that made the page wider than the window hid the numbers and brought a drawn horizontal bar; there is no horizontal bar.
- "make efficient designs pls" *(user, 2026-12-18)*

## Behaviour

- **The page number floats** left of each page, outside it, 16 px from its left edge: the page's number in the PDF, 36 px mono, medium weight, faint ink. It is drawn by the reader, never part of the page, so it does not print or export, and it takes no room: the pages are centred as if it were not there.
- It sits at the page's bottom edge; while that edge is below the view, it stays 12 px above the window's bottom edge within the page's own height, so as the page scrolls up it follows the page.
- When the space left of the page is narrower than the number and its 16 px gap, it fades out over 200 ms, and back in when there is room. That space runs to the window's left edge, to the open contents pane, or, for the right page of a pair (two pages side by side), to the left page.
- **A zoom moves them in real time.** While a zoom gesture scales the pages as one picture (`rendering.md`), the numbers take the picture's scale and shift in the same frame: each stays 16 px left of its page and at its bottom, at its own 36 px size. When pdf.js takes the new scale, the numbers are placed from the new layout in the same turn, so no frame shows them at an old place.
- **The scrollbar is drawn, not native.** The scroller's own scrollbar is hidden, since it would run under the top row and the notes pane. An 8 px capsule thumb (at least 40 px long) on a colourless track stands 10 px right of the pages, held inside the view (left of the open notes pane) while a zoomed page runs past it; the track runs from below the top row (48 px) to 12 px above the window's foot, and follows the pages' right edge through a zoom gesture. Drag the thumb to scroll; press the track to jump there. The thumb is ink at 25 % opacity, 40 % under the pointer.
- **No horizontal scrollbar.** A page zoomed wider than the view pans with Shift + wheel, a trackpad or a finger.
- **Only the near numbers exist.** A page's number is an element only while its page is within a view's height of the view, the gesture's picture taken into account; scrolling and zooming hand elements from the pages that leave to the pages that come (2026-12-19: a book of 1,168 pages had 1,168 of them, all restyled at every zoom step).
- **Nothing is rendered for them.** The numbers and the scrollbar are plain elements written straight from the scroller's events (`pageChrome.ts`), outside React: a scroll moves the thumb by a transform and lays nothing out; a zoom step sets three CSS variables on the numbers' layer; a new page layout is read once and written once.

## Never

- A page number that pushes the page off centre, or stays drawn where it has no room.
- A page number or scrollbar that stands still, fades or jumps while the pages zoom.
- A horizontal scrollbar.
- A scrollbar under the top row or the notes pane.
- A React render per scroll event or per zoom step for the numbers or the scrollbar.

## Status

- Met in the code and installed 2026-12-18 on the user's word ("install"); not yet confirmed by the user in their own browser.
- The first build (numbers and bars as React components measured after each layout) faded the numbers during a zoom and placed them a frame late; it is replaced.

## Where it lives

- `web/src/reader/pageChrome.ts` (the numbers and the scrollbar), `web/src/reader/zoom.ts` (`onPicture`: where the gesture's picture stands), `web/src/reader/ReaderPage.tsx` (the two host elements, `panes`), `web/src/styles.css` (`.pb-scroller`, `.pb-numbers`, `.pb-number`, `.pb-bar`).

## Checks

- `cd web && pnpm build`.
- Looked at in headless Chromium on 2026-12-18 against a two-paper library made for the look, at 1400 x 900 and 744 x 1133: a number rests 12 px above the window's foot (bottom at 888 of 900) and at its page's bottom once that is in view; in the middle of a Ctrl + wheel zoom each number's right edge is 16 px left of its page (398.5 against 414.5) and at the page's bottom, the same as after the zoom settles; at 744 wide, where the page fills the window, the numbers are hidden and the scroller is no wider than the window; zoomed to a page 2309 px wide in a 1400 px window there is one bar, the vertical one; dragging the thumb 200 px scrolled 2400 px and a press on the track jumped there.
