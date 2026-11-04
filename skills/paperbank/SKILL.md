---
name: paperbank
description: Find, read and cite papers in a paperbank library, and analyse them. Use when asked about papers in the library, to search the literature collection, read a paper's pages, get citations (BibTeX/RIS/CSL-JSON), or list papers by author, year, journal, tag or measured quantity.
---

# paperbank

Every command prints ONE JSON object: `{"ok": true, "data": ...}`, or `{"ok": false, "error": {"code", "missing", "fix"}}`.
When `ok` is false, run the `fix` command it gives. Never guess an id: get it from `filter` or `search`.

## Find papers

    paperbank filter --query '{"author": "Kitagawa", "year": {"gte": 2015}}' --json id,title,year,doi
    paperbank filter --query '{"tags": {"all": ["mof", "host-dynamics"]}}' --json id,title
    paperbank filter --query '{"measurement": {"quantity": "CO2 uptake"}}' --json id,title
    paperbank search 'linker rotation barrier' --limit 10          # ranked pages, with [snippet] and page
    paperbank search 'MIL-53(Al)' --exact                          # exact substring: formulas, codes
    paperbank search 'negative gas adsorption' --in claims         # extracted claims

Filter keys: id, title, author, year (int or {"gte","lte"}), container, doi (or null), type, kind
(paper | supporting-information), tags ({"all"} / {"any"}), study_type, measurement ({"quantity","unit"}),
analysed. All given keys must hold. `paperbank schema query` prints the schema.

## Read a paper

    paperbank read <id> --pages 1-<total>

The response holds `pages` ([{"page", "text"}]) and `next`. Call again with `--pages <next>` until `next`
is null. One call returns at most 40 KB, so a long paper takes several calls. Quote with the page
number: [p. N].

## Cite

    paperbank cite <id> [<id>...] --as bibtex      # or ris, csl-json, text --style harvard1
    paperbank cite --query '{"tags": {"all": ["mof"]}}' --as bibtex

## Look inside one paper

    paperbank show <id>        # record (registry metadata), analysis (claims, measurements with page quotes), tags
    paperbank open <id> [--page N]   # show the user the PDF in their browser (through their VS Code window)
    paperbank refs <id>        # its references that are in the library, and library papers citing it

## Maintain

    paperbank ingest --analyse    # file new PDFs from inbox/, then analyse every pending paper
    paperbank review list         # what ingest could not settle
    paperbank review reopen <id>  # a library paper filed under the wrong DOI goes back to review/; then
    paperbank review resolve <id> --doi <correct doi> && paperbank ingest --analyse   # refiled, same id
    paperbank analyse --pending   # run the per-paper analysis on new papers
    paperbank doctor              # what is wrong and how to fix it
