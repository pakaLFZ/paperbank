# Drop PDFs on the Library to add them

## Demand

- "make it so that I can drag paper into home, which automatically ingest the paper. and if we use deepseek for ingest, use flash instead of pro" *(user, 2026-11-29)*
- "current paperbank upload via gui increase parallel upload to 5 and make ingest 5 workers as well (like mnake it fast" *(user, 2026-11-29)*
- "drag into home should support folders and multiple files. if doi is not found, then leave doi. paper uploading showing as file row with raw filename, with a gray background based progress bar from left to right. add centralized toaste (notification) module if that helps" *(user, 2026-11-29)*

## Behaviour

- Dragging files over the Library page shows a sheet: "Drop PDFs or folders to add them to the library". Dropping adds every PDF among the dropped files and inside dropped folders, however deep; other files are skipped, and a drop with no PDF says so in a toast.
- Each PDF becomes a row above the paper list, under its file name as dropped. A grey fill grows from left to right as it uploads, with the percentage at the right; five upload at once. Once uploaded the row reads Waiting, then Filing, then Added, In review, Already in the library or Failed.
- The server writes each PDF into `inbox/` (named by its sha256, with a sidecar giving the dropped file name as `source_name`) and runs `paperbank ingest` in a child process, one at a time. That run extracts text and looks up DOIs for five papers at once (`ingest_jobs`), and PDFs dropped while it runs join it, so a large drop keeps five papers ingesting until the last one is filed. The text reader answers with one line of JSON and only a newline ends that line, so a paper whose text holds other line-break characters (U+2028 and the like) is read as any other.
- When no DOI is printed in the paper, the registry is searched for its first lines. A record found that way is taken only when its title has at least four content words (`searched_title_words_min`) and at least 70 % of its words stand together and in order on the first pages (`searched_title_together_min`). Before, it was enough that the words were somewhere on the page, so a test page was filed as an entry titled "document reader" *(found 2026-12-28)*. In a library of 824 papers, 34 were filed by such a search: 32 score 0.76 or more, and the two below, 0.25 and 0.44, had been filed under the wrong paper.
- A dropped PDF whose DOI is not found (ingest's review reason `no_doi_found` or `doi_not_confirmed_by_title`) is filed into the library without a DOI instead of waiting in `review/`: its record is made as `review resolve --no-doi` makes one, titled by the PDF's own title field when it holds a real title, else by the dropped file's name without `.pdf`, with no author and no year. Its citation says "n.d.". Renaming the paper in the Library changes the title shown.
- The papers a drop added are analysed by a detached `paperbank analyse <ids>` (log in `<root>/log/dropped-analyse-<time>.json`); the analysis model's default is `matsci/deepseek-v4-flash`.
- When papers are added the list reloads and a toast says how many. A file that went to review, was already in the library or failed gets its own toast with the reason. Finished rows leave after a few seconds.
- Toasts are one module for the whole app (`web/src/ui/toast.tsx`): `toast(text)` from anywhere, shown at the bottom centre, gone after about four seconds or on a click.

## Never

- Erasing a dropped PDF: a duplicate is handled by ingest's own rules (`CLAUDE.md`), everything else is filed or kept in `review/`.
- Analysing every pending paper after a drop: only the papers that drop added.

## Status

- Met in the code. Folder drops rely on the browser's `webkitGetAsEntry`, which the headless check cannot build; the check drops several files and a non-PDF.

## Where it lives

- `src/paperbank/notes/dropin.py` (inbox, the ingest child, filing without a DOI, analysis), `src/paperbank/serve.py` (`POST /api/inbox`), `src/paperbank/notes/routes.py` (`GET /api/inbox`), `src/paperbank/config.py` (`pi.model`).
- `web/src/library/inbox.ts` (reading the drop, uploads with progress, following each file), `web/src/library/Uploads.tsx` (the rows and the drop sheet), `web/src/ui/toast.tsx`.

## Checks

- `pytest -q tests/test_settings_dropin.py::test_dropped_pdfs_are_filed_and_one_without_a_doi_keeps_none`.
- `cd web && pnpm build`.
