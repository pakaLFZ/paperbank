# Settings and the citation format

## Demand

- "add a setting button in paperbank which is shown in home and read mode next to the light mode button, which opens to a new page of setting, and which allows u to choose ur format of citation. list a variety of choices. then, make citation display faster." *(user, 2026-11-29)*
- "I dont know why in setting page, for citation style, its so slow. try use a built in example. take the attention is all u need paper as example so that there is no delay" *(user, 2026-11-29)*

## Behaviour

- A gear button stands just left of the theme button in the top bar of the Library, Notes and Settings pages and in the reader's top row. It opens `/settings`.
- The Settings page has one section, "Citation format": one row per style, its name on the left and one built-in paper, Vaswani et al. 2017, "Attention is all you need" (NeurIPS 30), formatted in that style on the right. The examples are formatted once per server and reused, so the page fills with no wait. The chosen row is filled and ticked. A click chooses at once and is saved; a failed save puts the old choice back and says why in a toast.
- The styles, 19 of them: Harvard (Cite Them Right, the default), APA 7th edition, Chicago author-date, Chicago notes and bibliography, MLA 9th edition, IEEE, Vancouver, AMA 11th edition, Nature, Science, Cell, ACS, RSC, Angewandte Chemie, APS (Physical Review), AIP, Elsevier author-date, Elsevier numbered, Springer author-date.
- The Cite menu (reader and library rows, `paper-actions.md`) shows and copies the reference in the chosen style. A numbered style's label ("[1]", "1.") is left off, since a copied reference stands alone.
- The Cite menu opens filled: the reader asks for the paper's citation as the paper opens, and pointing at (or focusing) any Cite button asks for it before the click. Each paper's answer is kept for the page's life; choosing another style forgets them.
- The choice is kept in `notes.db` (`settings`, key `cite_style`), so it holds in every browser and on every port the app is opened through. `paperbank cite --as text --style <key>` takes the same keys.

## Never

- A style list that only names styles: each row shows its example, so the choice is made by looking.
- Fetching the citation only when the menu opens (the menu showed "Loading" first).
- Keeping the choice in the browser's storage: a forwarded port is a new origin and would lose it.

## Status

- Met in the code. The styles are the CSL project's files (zotero.org/styles, CC BY-SA 3.0) that citeproc-py formats without error; "Chicago notes and bibliography (full notes)" failed on two library records and was left out.

## Where it lives

- `src/paperbank/styles/*.csl`, `src/paperbank/citestyles.py` (keys, names, default, the example paper), `src/paperbank/citeformat.py` (`to_text`, the numbered label), `src/paperbank/notes/routes.py` (`GET`/`PATCH /api/settings`, `GET /api/cite/<id>?style=`), `src/paperbank/notes/db.py` (`setting`, `set_setting`).
- `web/src/settings/SettingsPage.tsx`, `web/src/ui/controls.tsx` (`SettingsButton`), `web/src/ui/citations.ts` (the kept citations and the early request), `web/src/ui/CiteButton.tsx`.

## Checks

- `pytest -q tests/test_settings_dropin.py` (every style formats a record with no numbered label; the choice is kept and used by `/api/cite`; an unknown style is refused).
- `cd web && pnpm build`.
