# Zotero, both ways, and Mendeley

## Demand

- "do u think we should have export to zotero" (asked whether, answered: yes, and import from Zotero matters more for people switching), then "go make them in a setting sectino" *(user, 2026-12-20)*
- "make sure in the setting page when this is done there is progress bar" *(user, 2026-12-20)*
- "also add import from zotero as well. both feature should be agent native and consider add a concise prompt in setting as well" *(user, 2026-12-20)*

- "also support mendalee pls"; asked which way, the user chose through Zotero; "basically if its difficult then have a built in agent skill prompt" *(user, 2026-12-20)*

## Behaviour

- **Settings, Zotero.** A folded section after Citation format (`web/src/settings/ZoteroSettings.tsx`) with three parts: Import from Zotero, Export to Zotero, Ask your agent. Each job runs on the library's server; the page asks how far it has gone every 0.6 s while it runs and draws a progress bar (a thin track, a dark fill that grows with what is done, `role="progressbar"`) with the step in words and "n of total": Reading the Zotero library, Filing papers, Placing marks and notes; Writing papers with their marks. When a job ends, one line says what it did; a failure says what was missing.
- **Import from Zotero.** A field for Zotero's data directory (the folder holding `zotero.sqlite`) on the library's own machine, `~/Zotero` when left empty, and Import. Zotero is only read: `zotero.sqlite` (with its journal) is copied and the copy is read, so a running Zotero, which keeps its database locked, is no obstacle (`src/paperbank/zotero/library.py`).
  - Every PDF attachment that is not in Zotero's trash is filed as a PDF dropped on the Library is (`notes/dropin.py`): its Zotero DOI is tried first, with the title check like any DOI (`doi_suggested`, never forced); when no DOI is found the paper is filed under its Zotero title, authors, editors, year, type and publisher, a person's own record, method `stated-no-doi`, with no DOI. Imported papers are not analysed. A PDF stored in Zotero (`storage:`) or linked by an absolute path is read; one linked under Zotero's base directory needs `--linked-base`; a missing file is counted and skipped.
  - Each Zotero annotation becomes the reader's own mark on the same spot: highlight, underline, note (a pinned comment), image (an area), ink (pen strokes) and text (words on the page), with its colour, its quote, its comment (Zotero's rich text as Markdown) and its tags. Zotero's positions are PDF points; pymupdf's page matrices turn them into fractions of the page as the reader shows it, crop box and rotation included (`zotero/marks.py`). Annotations Zotero read from the PDF file itself are left out, since the PDF already shows them. An item's own notes become comments pinned at the top left of page 1.
  - Importing again adds nothing twice: a paper is its PDF's sha256, and a mark's id is made from its Zotero key. A PDF whose bytes differ from a library paper with the same confirmed DOI is not filed (ingest's duplicate rule) and its marks are not brought over, since they were placed on other bytes; the summary counts it as "kept as the copy already here".
- **Export to Zotero.** "Export library" writes every paper into `paperbank-for-zotero.zip`, then "Download zip" fetches it. Unzipped, it holds `paperbank.ris` and `files/<id>/<name>.pdf`; in Zotero, File, Import..., `paperbank.ris`, "Copy files to the Zotero storage folder". Each paper is one RIS record (the registry record, `citeformat.to_ris`: the journal as `T2`, its abbreviation as `J2`), its PDF attached (`L1`, a path beside the .ris, which Zotero's RIS translator reads as an attachment) and every note that holds words (a comment, replies, an area, a pinned comment) as a Zotero note (`N1`, HTML: page, kind, quote, comment, thread, tags). The PDF is a copy with every mark written in as a standard PDF annotation (Highlight, Underline, Ink, Square, FreeText, Text), as the reader's "Download PDF with my marks" writes them; without the `[pymupdf]` extra the original PDF goes. The library's own PDFs are never changed.
- **From Mendeley.** Mendeley's local database has been encrypted since Mendeley Desktop 1.19, so a Mendeley library comes through Zotero, whose own importer (File, Import..., Mendeley Reference Manager (online import)) brings its papers, PDFs, highlights and notes from Mendeley's servers. The section shows that in three steps (let Mendeley sync; import it in Zotero; Import from Zotero here) and a built-in prompt that walks an agent through it, asking the user to do the one step that needs their Mendeley login. The agent skill says the same.
- **Agent native.** Both are commands with one JSON answer, `paperbank zotero import [--from DIR] [--linked-base DIR]` and `paperbank zotero export --out FILE.zip [<id>...]`, and MCP tools, `zotero_import` and `zotero_export`; the skill (`skills/paperbank/SKILL.md`) says when and how to use them. Every refusal names what was missing and the command that fixes it (`no_zotero`, `missing_extra`, `import_running`, `no_export`). Settings, Ask your agent, shows one short prompt each for import, Mendeley and export, with a copy button.

## Never

- A write to Zotero's files.
- A Zotero DOI accepted without the title check.
- Marks placed on a PDF whose bytes are not the ones they were made on.
- A paper filed twice, or a mark added twice, by importing again.

## Status

- Built 2026-12-20. Checked against Zotero 10.0.11 on this Mac with a scratch data directory: two items saved through Zotero's own connector (PDFs stored in `storage/<key>/` as Zotero stores them), six annotations of every kind added in Zotero's tables, then `paperbank zotero import`: both papers filed (one by DOI, one under its Zotero record), all seven marks and notes placed, the highlight's rectangle equal to the words' to five decimals. The export's `paperbank.ris` sent to that Zotero through its connector import gave three journal articles with their notes; the connector does not take local files, so the `L1` attachments were checked against Zotero's RIS translator (relative paths are kept as attachment paths) and not through File, Import... by hand. The Settings section was driven in headless Chromium: both progress bars move, the summaries show, the zip downloads.
- Not covered: Zotero group libraries are read with the user's own (all libraries in the one database, each mark's id keeps its library); EPUB and snapshot attachments; annotations on EPUBs.

## Where it lives

- `src/paperbank/zotero/` (`library.py` reads a Zotero data directory, `marks.py` turns annotations into notes and back, `importer.py` and `export.py` are the two jobs with their progress, `routes.py` serves `GET /api/zotero`, `POST /api/zotero/import`, `POST /api/zotero/export`, `GET /api/zotero/export.zip`), `src/paperbank/cli/zotero.py`, `src/paperbank/cli/mcp.py` (`zotero_import`, `zotero_export`), `src/paperbank/notes/dropin.py` (`take(stated=, doi_suggested=, analyse=)`), `src/paperbank/ingest.py` (`resolve(suggested=)`, sidecar `doi_suggested`).
- `web/src/settings/ZoteroSettings.tsx`, `web/src/settings/SettingsPage.tsx`, `web/src/api.ts`.

## References

- Zotero's database tables: https://github.com/zotero/zotero/blob/main/resource/schema/userdata.sql; annotation types (1 highlight, 2 note, 3 image, 4 ink, 5 underline, 6 text): https://github.com/zotero/zotero/blob/main/chrome/content/zotero/xpcom/annotations.js
- Zotero's data directory: https://www.zotero.org/support/zotero_data
- Zotero's RIS translator (`L1` as an attachment path, `N1` as a note): https://github.com/zotero/translators/blob/master/RIS.js
- Moving to Zotero, importing a RIS file with its files: https://www.zotero.org/support/kb/importing
- Zotero's Mendeley import (online, with annotations): https://www.zotero.org/support/kb/mendeley_import; the local route needs Mendeley Desktop 1.18, from before the database was encrypted: https://www.zotero.org/support/kb/mendeley_local_import

## Checks

- `pytest -q tests/test_zotero.py` (a Zotero directory built with Zotero's tables: read as values; imported with every kind of mark on its spot, a deleted and a file-drawn annotation left out, the item note pinned, the stated record; imported again with nothing added; exported as RIS with `L1` and `N1` and PDFs carrying the annotations; the page matrices with a crop box).
- `cd web && pnpm build`.
