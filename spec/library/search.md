# Library search

## Demand

- "very werid, when I search Bench, the benchmark paper dont show up, but its in the first row" *(user, 2026-12-07)*; "fix" *(user, 2026-12-07)*
- "I realized in paperbank I cannot search doi or arvix id to get the paper, add this feature." *(user, 2026-12-20)*

## Behaviour

- The Library's search field (and `@` in a comment, which uses the same route) treats the last word typed as the start of a word: "Bench" finds "Benchmarks" in a title, an author list, an abstract or the full text. Every earlier word must appear whole, as before.
- Papers whose title, authors or abstract match are listed under Papers, above the pages of text that match (In the text).
- The CLI's `paperbank search` keeps whole-word matching; only the reader's typing field adds the prefix.
- **A DOI or an arXiv id finds its paper.** When the whole search field is one identifier (spaces and a trailing full stop ignored), the Library looks it up instead of searching words. It reads "10.1103/PhysRevB.64.184307", "doi:10.…" and "https://doi.org/10.…" as a DOI; "1703.06114", "1703.06114v3", "arXiv:1703.06114", "https://arxiv.org/abs/…" or ".../pdf/…", the arXiv DOI "10.48550/arXiv.1703.06114" and an old id after "arXiv:" (such as "arXiv:hep-th/9901001") as an arXiv id, whatever the version and case. Under Papers come the papers whose DOI is that identifier (an arXiv id matches 10.48550/arXiv.<id>) and those whose first page prints it (the arXiv stamp down the margin, a "DOI:" line), so a paper filed under its journal DOI is found by its arXiv id too. Every page that prints the identifier is listed under In the text, so papers citing it show there and not under Papers. It is worked out in the app from the library list and the full-text search the server already serves (`spec/reader/citations.md`, the server is a database), so it works with any server version.

## Never

- A paper citing the typed identifier listed under Papers as if it were the paper.
- Whole-word matching in the search field: a partly typed word found nothing, so a paper in the first row of the unsearched Library disappeared as soon as its title was typed.

## Status

- Met.

## Where it lives

- `query.fts_terms(text, typing=True)`; `search.search_meta` and `search.search_pages` take `typing`; `notes/routes.library` passes it.
- Identifiers: `web/src/library/identifier.ts` (reading and matching), `web/src/library/findIdentified.ts` (the answer), `ask` in `web/src/library/LibraryPage.tsx`.

## Checks

- `tests/test_core.py::test_fts_terms_quote_every_word`, `tests/test_notes.py::test_library_search_matches_the_word_being_typed`.
- `cd web && pnpm test` (`src/library/identifier.test.mjs`).
- Tried on 2026-12-20 against a scratch library of four papers: "1612.00593" found PointNet (filed under its CVPR DOI) by its arXiv stamp; "https://arxiv.org/abs/1703.06114v2" found Deep Sets; "10.1103/PhysRevB.64.184307" found its paper; "https://doi.org/10.48550/arXiv.1511.06391" listed only Order Matters under Papers, with Deep Sets' reference page under In the text; "10.9999/nothing" showed Nothing matches.
