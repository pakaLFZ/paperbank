# Comments: naming a paper with @

## Demand

- "support @[paper] which when input it auto search for paper for easy in note paper crosslinknig" *(user, 2026-11-28)*

## Behaviour

- In any comment or reply editor, typing `@` at the start of a word opens a list of papers. `@` alone lists the library as it opens (last read first); each letter after it searches titles, authors and the full text (`GET /api/library?q=`). Each row shows the paper's label (`Alpha 2020`) and its title.
- Enter or a click on a row writes `[@Alpha 2020](/read/<paper id>)` in place of what was typed. Away from the cursor's line the editor shows it as the link text only.
- In a shown comment the mention is a quiet chip; clicking it opens that paper in the reader in the same tab.
- An `@` inside a word (an e-mail address) opens nothing.

## Never

- A mention stored as anything but a Markdown link with the paper's full id (a label alone is not an identity).

## Status

- Met in the code; not yet tried by the user. Backlinks (the papers that mention this one) are not built and were not asked for.

## Where it lives

- `web/src/notes/attach.ts` (`paperMentions`), `web/src/notes/MarkdownEditor.tsx` (`autocompletion`), `web/src/notes/markdown.ts` (`a.mention`), `web/src/notes/NoteCard.tsx` (`Body`).

## Checks

- `cd web && pnpm build`.
