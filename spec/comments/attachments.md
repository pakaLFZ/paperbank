# Comments: attached files

## Demand

- "comments support file upload and image preview" *(user, 2026-11-28)*

## Behaviour

- A file reaches a comment by the paperclip button beside the comment box and beside the reply box, by pasting it, or by dropping it on any comment editor. Several at once are allowed.
- The file is in the text the moment it is chosen: an image as `![name](address)`, any other file as `[name](address)`. Until the upload lands the address is a local one and the image already shows; when it lands the address becomes `/files/<sha256>/<name>`. A note or reply sent before then waits for its uploads and is stored with the lasting address.
- Images show in place in the editor (away from the cursor's line) and in every shown comment, at most 320 px high in a card, 180 px in the editor. Other files are links that open in a new tab.
- The server keeps each file once under the sha256 of its bytes: `<root>/notes/files/<sha256>/<name>`. `POST /api/files` takes the raw bytes with an `X-Filename` header (URL-encoded) and answers `{url, name, size, type}`; files above 64 MB are refused with the limit named. `GET /files/<sha256>/<name>` serves it, cached for good.
- Deleting a note keeps its files (nothing is deleted but a proven duplicate).

## Never

- Files inside notes.db, or a file keyed by its name or upload time.

## Status

- Met in the code; not yet tried by the user.

## Where it lives

- `src/paperbank/notes/routes.py` (`upload`, `attached`), `src/paperbank/serve.py` (`do_POST`), `web/src/api.ts` (`uploadFile`, `settled`), `web/src/notes/attach.ts` (`insertFiles`), `web/src/notes/MarkdownEditor.tsx` (paste, drop, `ImageWidget`), `web/src/ui/AttachButton.tsx`.

## Checks

- `tests/test_notes.py::test_attached_files_and_pdf_ranges`; `cd web && pnpm build`.
