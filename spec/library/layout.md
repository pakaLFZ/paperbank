# Library and Notes: one column

## Demand

- "libary and note panel the input bar width are not the same for some reason. make them consistent" *(user, 2026-11-28)*

## Behaviour

- The Library and Notes pages put their search field and list in a column 860 px wide (content width, padding outside it), centred, so the two search fields have the same width at every window size.

## Never

- One page measuring 860 px with its padding inside and the other without.

## Status

- Met in the code.

## Where it lives

- `web/src/library/LibraryPage.tsx` (`box-content max-w-[860px]`), `web/src/notes/NotesPage.tsx` (`max-w-[860px]` inside a padded `main`).

## Checks

- `cd web && pnpm build`.
