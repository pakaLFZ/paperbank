# Library and Notes: one column

## Demand

- "libary and note panel the input bar width are not the same for some reason. make them consistent" *(user, 2026-11-28)*

- "when fetching data, e.g. at home, show a spinner." *(user, 2026-12-18)*
- "home paper no need to show that many all at once, as we have auto paging feature (we should have)" *(user, 2026-12-18)*
- "home scroll bar should use the reader scroll bar design, also the top bar seems to have a too large margin to the app edge, make top bar compact (I mean home). home top bar should be the same layout as the reader top bar" *(user, 2026-12-18)*
- "home results should be cached so that from reader mode back to home should have no spinner. also home showing paper should with step wise fade (ie top row fade in fastest)" *(user, 2026-12-18)*
- "I said when returning to home I do not want to see the spinner as I want home result to cache. also, wait for 0.2 s before showing spinner. spinner fade in and out as well" *(user, 2026-12-18)*
- "can u also add at home we can display paper by date added, accessed (read, which is not upload), and by name (forward or backward)" *(user, 2026-12-19)*; then "the order button is not clean. it has to be minimal. that button has too much text when in display" *(user, 2026-12-19)*
- "top bar on home, libary, topic, note, add a add paper option, which if hover it says drag to home is fine as well while if click it show the upload api" *(user, 2026-12-19)*

## Behaviour

- **Add paper** stands in the top row of the Library, Topics and Notes, in the left group after Library, Topics and Notes, as words like theirs with no icon (`web/src/ui/AddPaperButton.tsx`): its tip reads "Or drop PDFs on the Library"; a click opens the system's picker for PDF files (several at once), and the chosen files are sent as dropped ones are (`library/inbox.ts`), into the library shown. From Topics or Notes it then goes to the Library, where each file's progress shows. *(user, 2026-12-19: "add paper should be part of left side's button, and its text with no icon as well")*
- **Sorting the Library** (`web/src/library/SortMenu.tsx`). Beside the "Papers" heading a small icon button (two arrows, no text) opens a menu: Last read, Date added, Name, then the two directions, the chosen ones ticked: Newest first / Oldest first for a date and A to Z / Z to A for a name. Last read is when the paper was last opened in the reader (`reading.at` in `notes.db`); filing, uploading and notes do not count. Date added is when the paper was filed in this library: the `at` of the first event in its folder's `events.jsonl`, which a bundle copy carries along (`src/paperbank/added.py`, `added` in `/api/library`). Papers with no such date (never read) come after the dated ones in either direction. Names follow the shown title, accents and case ignored, numbers in number order. Pinned papers keep their own section above; a search keeps its relevance order and shows no sort button. The choice is kept in this browser or app (`localStorage["paperbank.librarySort"]`), like the theme; the first order is Last read, newest first.

- The Library and Notes pages put their search field and list in a column 860 px wide (content width, padding outside it), centred, so the two search fields have the same width at every window size.

- **Waiting shows, but not at once.** While the Library, Notes or Topics waits for the server, a small turning ring with a word ("Loading the library", "Searching", "Loading notes", "Loading topics") stands where the list will be (`web/src/ui/Spinner.tsx`). It shows only after 0.2 s of waiting, so a quick answer shows no ring; it fades in and out over 180 ms, and while it fades out it takes no room.
- **Auto paging.** The Library draws its first 50 papers; scrolling to within a screen of the last drawn one draws 50 more, with the ring below until all are drawn (`web/src/ui/useAutoPage.ts`). A new search starts again from the first 50. Pinned papers are always all drawn.

- **The top row is the reader's.** The Library, Topics, Notes and Settings share one top row laid out as the reader's (`reader/panels.md`): 40 px of matte glass (`.matte`) the page scrolls under, its 32 px buttons 8 px from the window's edges, the places (13 px) on the left and, together at the right end, the device picker, the theme, Settings and the window buttons (`web/src/ui/TopBar.tsx`). It no longer centres in a 1180 px column (*superseded*: a 56 px bar centred in the page's column).
- **The scrollbar is the reader's.** These pages hide the native scrollbar and draw the reader's capsule thumb on a colourless track at the right edge, from below the top row to 12 px above the foot; drag the thumb, or press the track to jump (`web/src/ui/Scroller.tsx`).

- **The Library remembers.** Its answers are kept by search words for the page's life (`web/src/library/libraryCache.ts`, the last 24): going back to the Library from a paper shows the list at once with no spinner, and a fresh answer asked for in the background replaces it. A rename, pin or delete on the page changes every kept answer too. The spinner shows only when there is nothing kept for those words.
- **The Library is live.** A paper filed, changed, taken out, renamed or pinned by anyone (an agent, the command, another window) shows in the open Library within about 2 s: each such write is a "library" event on the stream the notes already use (`GET /api/events`), and the page asks for its list again 0.3 s after the last of them. The search words, the rows in view and the selection stay; an answer that says the same draws nothing. After a break in the stream (an ssh tunnel that fell, a server started again) the page asks once more, so nothing filed meanwhile is missed. Topics hears the same event. *(found 2026-12-28: an empty library said "Nothing matches." until the app was started again)*
- An empty Library with no search says "No papers yet."; "Nothing matches." is the answer to a search.
- **Rows fade in from the top.** As a list appears, each row fades in (260 ms, rising 4 px) 22 ms after the one above, up to 18 steps, counting again every 50 rows (each page of the auto paging); with reduced motion they show at once (`.pb-row-in`, `rowDelay`).

## Never

- One page measuring 860 px with its padding inside and the other without.

## Status

- Met in the code.

## Where it lives

- `web/src/library/LibraryPage.tsx` (`box-content max-w-[860px]`), `web/src/notes/NotesPage.tsx` (`max-w-[860px]` inside a padded `main`).
- The live list: `src/paperbank/index.py` (`filing`, `tell`), `src/paperbank/notes/db.py` (`library_changed`), `web/src/api.ts` (`onNoteEvent`, its "back"), `web/src/library/LibraryPage.tsx` (`load`).

## Checks

- `pytest -q tests/test_notes.py::test_open_pages_hear_when_the_librarys_papers_change`.
- `cd web && pnpm build`.
- Looked at in the desktop app on 2026-12-18: going from a paper back to the Library showed its 50 rows in the first 40 ms and no ring in view (the only ring was the auto paging one, 2 600 px down).
