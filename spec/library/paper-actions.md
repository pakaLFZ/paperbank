# Cite, rename and delete a paper

## Demand

- "add a feature of citation as a top button in the top row, and in the search panel (the home page). in the home page citatino works as a little button that shows up by the right only by hovering, which then show buttons by the right, and the title, if have little space, show up as ... (so that the buttons will overlap the author column, which is fine). citation is the most right one, then its rename and delete, which, if clicked delete, there is confirmation, and delete show option of also delete notes. rename is done by the row show the name completely which user can input." *(user, 2026-11-29)*

- "paperbank in the opened paper header row add print option to print the pdf" *(user, 2026-12-07)*

## Behaviour

- The reader's top row has a Cite button (quote mark) beside Download. It opens a menu with the formatted reference (in the style chosen in Settings, `spec/app/settings.md`, when the `[cite]` extra is installed; the citation is asked for before the click, so the menu opens filled) and three rows: Copy reference, Copy BibTeX, Copy RIS. A click copies that format and shows a tick for a moment.
- The reader's top row has a Print button (printer) right of Download. It opens the browser's print dialog for the paper's own PDF (the stored file, without the reader's marks), loaded into an offscreen frame; where the browser cannot print a PDF frame, the PDF opens in a new tab to print from there.
- A paper row in the Library shows three buttons at its right end only while it is pointed at (or one of its buttons has focus, or one of its menus is open). From the right: Cite, Rename, Delete. They cover the author column; the title stops before them and ends in "...".
- Cite on a row opens the same menu as the reader's.
- Rename turns the row into a text field holding the whole title, wrapped onto as many lines as it needs, selected. Enter or leaving the field saves; Escape keeps the old title. An empty title brings back the registry's. The new title is the one the Library, the Reader and the Notes cards show, and the Library search finds it. It is kept in `notes.db` (`titles`); `record.json` is never changed, so citations stay the registry's.
- Delete asks first: "Delete this paper?", with "Also delete its notes" (shown only when the paper has notes, off by default), Cancel and Delete. Delete moves the paper's folder to `<root>/trash/<id>/`, removes its by-name link and its index rows, and the row leaves the list. With the box ticked, every live note of the paper is marked deleted (each can still be restored from Notes). Nothing is erased: moving the folder back to `library/<aa>/` and running `paperbank reindex` restores the paper.

## Never

- Writing a renamed title into `record.json` (registry data only, `CLAUDE.md`).
- Erasing a deleted paper's PDF: `CLAUDE.md` allows deletion only of a proven duplicate, so a deleted paper goes to `trash/`.

## Status

- Met in the code.

## Where it lives

- `web/src/ui/CiteButton.tsx` (the menu, used by both places), `web/src/library/PaperRow.tsx` (the row, its actions, the rename field and the delete confirmation), `web/src/reader/ReaderPage.tsx` (the top row), `web/src/reader/printPdf.ts` (Print).
- `src/paperbank/notes/routes.py`: `GET /api/cite/<id>`, `PATCH /api/paper/<id>` `{title}`, `DELETE /api/paper/<id>?notes=1` (`remove_paper`); `src/paperbank/notes/db.py`: `rename`, `titles`, `delete_paper_notes`.

## Checks

- `pytest -q tests/test_notes.py::test_cite_rename_and_remove_a_paper`; `cd web && pnpm build`.
