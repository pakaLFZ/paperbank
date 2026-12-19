# Agent highlights: an agent marks the key sentences of a paper

## Demand

- "edit paperbank so that now agent can help user highlight key sentences." *(user, 2026-12-04)*

## Behaviour

- `paperbank notes highlight <paper id> 'sentence' ['sentence'...] [--page N] [--color #rrggbb] [--comment 'why'] [--tag T] [--as A]` highlights each sentence where it stands in the PDF, as a highlight note in `notes.db` written by the agent (A, default `agent`; `user` is refused as the reader's name).
- The sentence is copied from `paperbank read`. It is found by its letters and digits alone, after folding case, ligatures and quote marks, so spacing, hyphenated line breaks, punctuation and subscripts the PDF splits off still match. The highlight covers the words the sentence touches, one rectangle per text line, as fractions of the page.
- Every sentence must stand in exactly one place (on page N with `--page`) before any is written: a sentence found nowhere is refused as `sentence_not_found` naming `paperbank read`; a sentence found more than once is refused as `sentence_ambiguous` with its pages and the `--page` fix. A refused call writes nothing.
- The stored quote is the PDF's own words, joined as the reader joins a selection: a word broken by a hyphen at a line's end is made whole ("dom-" and "inant" give "dominant"; before a capital the hyphen stays, "Al-" and "Cu" give "Al-Cu"), and pieces of a word that touch on their line stay together ("CO" and a subscript "2" give "CO2"). Until 2026-12-20 the words were joined by spaces and a quote read "the dom- inant long-range attractive interaction". The reader shows the highlight at once through its event stream. A highlight without `--comment` is a mark on the page only; with a comment it is a note in the notes panel and on the Notes page (`marks-and-comments.md`). `notes watch` does not echo the agent's own highlights.
- Needs the `[pymupdf]` extra; without it the refusal gives the `pip install` command.

## Never

- Writing into the PDF: its bytes are its id.
- Some sentences of a call written and others refused.

## Status

- Met in the code; not yet looked at in a browser by the user.

## Where it lives

- `src/paperbank/notes/sentence.py` (`occurrences`, `line_rects`: values in, values out), `src/paperbank/cli/notes.py` (`highlight`, `agent_name`).

## Checks

- `pytest -q tests/test_notes.py::test_sentence_found_across_hyphen_break_and_split_subscript` (`sentence.matched_text`: "adsorption of CO2", "Al-Cu alloys").

- `tests/test_notes.py`: `test_sentence_found_across_hyphen_break_and_split_subscript`, `test_agent_highlights_a_sentence`.
