# arXiv preprints file under their arXiv DOI

## Demand

- "do u think u can make arvix paper ingest easier?", then "go" to the proposal: look an arXiv id up as its DataCite DOI, also read the id from the file name, keep the title check *(user, 2026-12-22)*
- Ingest found the arXiv stamp but resolved it only through manubot, an optional extra not installed on the server, so every arXiv preprint went to `review/` as `no_doi_found` *(from code, 2026-12-22)*

## Behaviour

- `paperbank ingest` reads arXiv ids from pages 1-2 (the stamp down the margin, "arXiv:2610.36647v1") and then from the file name when it is named as arXiv serves it ("2610.36647v1.pdf", a browser copy "2610.36647v1 (1).pdf", "arXiv_2610.36647.pdf").
- Each id is looked up as its DataCite DOI, `10.48550/arxiv.<id>`, through the same DOI lookup as any other DOI; manubot is tried only when that finds nothing.
- The paper is filed under that DOI (method `arxiv`) only when the record's title matches the first pages (`title_match_min`); otherwise it goes to `review/` as before.
- DOIs printed on the pages are tried first, so a preprint that prints its journal DOI files under the journal DOI.

## Never

- Filing a preprint under an id read from its file name without the title check: a renamed file must not file under someone else's record.
- Making manubot a required dependency for arXiv filing.

## Status

- Met in the code. Old-style ids ("hep-th/9901001") are still read only through manubot.

## Where it lives

- `src/paperbank/doi.py` (`arxiv_from_filename`, `arxiv_doi`, `arxiv_candidates`), `src/paperbank/ingest.py` (`resolve`), `src/paperbank/resolver.py` (`csl_for_doi`, `csl_for_arxiv`).

## Checks

- `pytest -q tests/test_core.py::test_arxiv_id_from_file_name_and_its_doi`.
- `pytest -q tests/test_ingest.py -k arxiv`.
- 2026-12-22 on fornax: `csl_for_doi("10.48550/arxiv.2610.36647")` returned "Designing Geared Molecular Rotors in Flexible Metal-Organic Frameworks" from DataCite.
