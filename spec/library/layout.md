# Library and Notes: one column

## Demand

- "libary and note panel the input bar width are not the same for some reason. make them consistent" *(user, 2026-11-28)*

- "when fetching data, e.g. at home, show a spinner." *(user, 2026-12-18)*
- "home paper no need to show that many all at once, as we have auto paging feature (we should have)" *(user, 2026-12-18)*
## Behaviour

- The Library and Notes pages put their search field and list in a column 860 px wide (content width, padding outside it), centred, so the two search fields have the same width at every window size.

- **Waiting shows.** While the Library, Notes or Topics waits for the server, a small turning ring with a word ("Loading the library", "Searching", "Loading notes", "Loading topics") stands where the list will be (`web/src/ui/Spinner.tsx`).
- **Auto paging.** The Library draws its first 50 papers; scrolling to within a screen of the last drawn one draws 50 more, with the ring below until all are drawn (`web/src/ui/useAutoPage.ts`). A new search starts again from the first 50. Pinned papers are always all drawn.

## Never

- One page measuring 860 px with its padding inside and the other without.

## Status

- Met in the code.

## Where it lives

- `web/src/library/LibraryPage.tsx` (`box-content max-w-[860px]`), `web/src/notes/NotesPage.tsx` (`max-w-[860px]` inside a padded `main`).

## Checks

- `cd web && pnpm build`.
