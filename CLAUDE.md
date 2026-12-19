# paperbank — rules for working on this repository

paperbank is a product: a stranger, or an AI agent given only the README, the wiki (https://github.com/pakaLFZ/paperbank/wiki) and `--help`, must be able to run it on their own papers. The CLI, its JSON envelopes, its refusals, the README and the wiki are the interface. The README is the product page; the full manual (every command, the data root, ingest, the reader) lives in the wiki, and a changed behaviour is written there.

## Rules

- **Code follows `spec/`.** Each file there records a feature as the user described it (Demand, Behaviour, Never, Status, Where it lives, Checks; `spec/README.md`). A changed demand is restated to the user, written into its spec file, and only then built.
- **Identity is the sha256 of the PDF bytes.** Never key anything by a DOI, a title, a parsed value, a
  policy or a settings digest. Editing the package must never move a library folder.
- **The citation record is registry data only**, except for a document with no DOI of its own, whose record a
  person states through `review resolve --no-doi` (method `stated-no-doi`), and a PDF dropped on the Library whose DOI is
  not found, filed the same way under its PDF title or file name (`spec/library/drop-to-add.md`), and a paper imported from Zotero whose DOI is not found, filed under its Zotero title, authors and year (`spec/app/zotero.md`). Nothing a model writes ever enters `record.json`.
  Model output lives in `analysis.json` and is verified by code (`analyse/verify.py`) before it is written.
- **Nothing is deleted except a proven duplicate.** That is an incoming file whose sha256, or whose
  title-confirmed DOI, already belongs to a library paper, or a manuscript replaced by its publisher
  version. Every other doubt goes to `review/`.
- **Core takes values and returns values.** `doi`, `textnorm`, `locate`, `match`, `csl`, `citeformat`,
  `pages`, `query`, `tags`, `policy`, `schemas`, `notes/sentence` and `analyse/verify` import no path, network,
  argparse or printing. Scratch (`store`, `ingest`, `index`, `resolver`, `pdftext`, `cli/`,
  `analyse/runner`) imports core, never the reverse.
- **No machine paths in the package.** Locations come from the config file. Policy, meaning
  thresholds, markers and the tag vocabulary, lives in `policy/policy.json` and is digested.
- **Every refusal names what was missing and the command that fixes it** (`refusal.Refusal`).
  Never add an adapter for untidy input; document the accepted shape and refuse the rest by name.
- **Every `.py` file stays under 500 lines**, tests included. No `utils.py`, `helpers.py`, `misc.py`,
  `common.py` or `core.py`. `tests/test_cli.py` enforces both.
- **Optional engines and formatters are extras** (`[docling]`, `[pymupdf]`, `[cite]`, `[manubot]`,
  `[vectors]`). A missing extra is refused with its `pip install` command.
- Run `pytest -q` before every commit. Commits carry no AI attribution.
