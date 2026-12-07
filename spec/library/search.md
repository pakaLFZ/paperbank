# Library search

## Demand

- "very werid, when I search Bench, the benchmark paper dont show up, but its in the first row" *(user, 2026-12-07)*; "fix" *(user, 2026-12-07)*

## Behaviour

- The Library's search field (and `@` in a comment, which uses the same route) treats the last word typed as the start of a word: "Bench" finds "Benchmarks" in a title, an author list, an abstract or the full text. Every earlier word must appear whole, as before.
- Papers whose title, authors or abstract match are listed under Papers, above the pages of text that match (In the text).
- The CLI's `paperbank search` keeps whole-word matching; only the reader's typing field adds the prefix.

## Never

- Whole-word matching in the search field: a partly typed word found nothing, so a paper in the first row of the unsearched Library disappeared as soon as its title was typed.

## Status

- Met.

## Where it lives

- `query.fts_terms(text, typing=True)`; `search.search_meta` and `search.search_pages` take `typing`; `notes/routes.library` passes it.

## Checks

- `tests/test_core.py::test_fts_terms_quote_every_word`, `tests/test_notes.py::test_library_search_matches_the_word_being_typed`.
