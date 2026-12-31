---
name: paperbank
description: Find, read and cite papers in a paperbank library, and analyse them. Use when asked about papers in the library, to search the literature collection, read a paper's pages, get citations (BibTeX/RIS/CSL-JSON), or list papers by author, year, journal, tag or measured quantity.
---

# paperbank

Every command prints ONE JSON object: `{"ok": true, "data": ...}`, or `{"ok": false, "error": {"code", "missing", "fix"}}`.
When `ok` is false, run the `fix` command it gives. Never guess an id: get it from `filter` or `search`.

`paperbank skill` prints this first part as plain text, `paperbank skill TOPIC` one topic of the list at its end,
`paperbank skill all` everything. `paperbank --help` lists every command.

## Find papers

    paperbank filter --query '{}' --json id,title,year             # every paper; `paperbank topics`: by topic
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

    paperbank cite <id> [<id>...] --as bibtex      # or ris, csl-json, text --style nature
    paperbank cite --query '{"tags": {"all": ["mof"]}}' --as bibtex

## Look inside one paper

    paperbank show <id>        # record (registry metadata), analysis (claims, measurements with page quotes), tags
    paperbank open <id> [--page N]   # show the user the PDF in their browser (through their VS Code window or ssh session)
    paperbank refs <id>        # its references that are in the library, and library papers citing it

## Answer the user's notes

The user reads and annotates papers in the reader (`paperbank` with no command). Each mark is a note with a quote
or a picture, an optional Markdown comment, tags and a thread.

    paperbank notes watch                       # one JSON line per thing the user did; run it in the background
    paperbank notes search 'words' [--paper ID] [--commented]
    paperbank notes show <note id>              # the quote, comment, reference and whole thread
    paperbank notes reply <note id> 'text'      # answer in the thread; the user sees it at once
    paperbank viewing                           # the paper and page the user has open, and the words they selected
    paperbank invite <paper id> ['sentence'] [--page N] [--text 'why'] [--wait]   # a notification; Show me scrolls there

When the user says "this", "here" or "the selected sentence", run `paperbank viewing` first: it names the paper, the
page and the selected words. To show the user a place, send `paperbank invite` with the sentence exactly as
`paperbank read` printed it and a short reason; never ask them to scroll themselves. The view moves only if they
press Show me; `--wait` tells you whether they did.

The notes are written for the user to read later, not as tasks: reply when the user asks a question in a comment or
asks you to, and cite the page you answer from.

## Name a place, trace a number

A paper is its id (the first characters are enough), a place in it the id and a page, a note its note id. The reader's
Copy this place pastes as `<label> "<title>", page N, note <note id> (paperbank <paper id>)`, the note only when one
is chosen: `paperbank read <paper id> --pages N`, `paperbank notes show <note id>`.
What `paperbank show` calls an analysis holds each claim and measurement with the page and the quote it was found in.

## Rules

- Quote with the page number, `[p. N]`, from what `paperbank read` printed.
- Take every citation from `paperbank cite`: the record is the DOI registry's; never write one yourself.
- Never ask the user to scroll: `paperbank invite`. The view moves only if they press Show me.
- Settle the folders with the user before filing a library; `folder apply --replace` only when the user asks.
- Links between papers are found by code, never by you; a link made by hand carries its reason.
- Ingest never files without a confirmed DOI. What it could not settle is in `paperbank review list`.

## Topics

| `paperbank skill ...` | Holds |
|---|---|
| `notes` | highlight a paper's key sentences, export its notes |
| `openalex` | search outside the library, follow citations |
| `requests` | ask the user for papers you need |
| `folders` | classify the library: the Topics page |
| `links` | which papers cite each other, and which cited works are missing |
| `zotero` | Zotero and Mendeley, both ways |
| `ingest` | file new PDFs, review, analyse, doctor |

## notes: Highlights and export

    paperbank notes highlight <paper id> 'sentence' ['sentence'...] [--page N] [--comment 'why it matters']
    paperbank notes export <paper id>           # that paper's notes as Markdown with references

When the user asks you to highlight a paper's key sentences, read it with `paperbank read`, choose the sentences and
pass each one exactly as `read` printed it (whole sentences; spacing and punctuation may differ). The highlights show
in the reader at once. Add `--comment` to say why a sentence matters: a commented highlight is listed as a note. A
sentence found nowhere or in several places is refused and nothing is written; fix it with `--page N` or more words.

## openalex: Search outside the library (OpenAlex)

    paperbank openalex search 'q1' 'q2' ... --grep 'void|channel'     # 15-30 phrasings at once, abstracts included
    paperbank openalex cites <W-id|DOI> ... --json id,year,title,paperbank   # follow-ups: works citing the seeds
    paperbank openalex refs <W-id|DOI>                                 # the seeds' references
    paperbank openalex find '<DOI or title>'                           # the W-id of one work

Search wide (many phrasings, the same method has different names in different fields), then hop forward
from the 3-6 central works, then read abstracts of what survives `--grep`. `paperbank` in each work is the
library id when it is already held. Every run is recorded under `<root>/openalex/`.

## requests: Ask the user for papers

    paperbank request add <W-id|DOI>... --batch <topic> --reason 'why it matters'   # queue papers you need
    paperbank request list [--batch <topic>]                                        # pending / received
    paperbank request open --batch <topic>      # the user's command: publisher pages open in their browser
    paperbank request watch --batch <topic> [--settle 300]   # tells you when the papers are in; run it in the background

Queue a paper when the question needs its full text and `paperbank` in its OpenAlex record is null. Tell the
user the batch name and the command `paperbank request open --batch <topic>`; after they upload and
`paperbank ingest`, the paper shows as received.

Then start `request watch` in the background and go on with other work; never call `request list` in a loop. It prints
one JSON line as each paper is filed (`paper` is its id, `read` the command that reads it) and ends when the batch is
filled. A paper is filed before it is analysed: read it with `paperbank read` at once, without waiting for the analysis.
If your tool wakes you only when a command ends, add `--settle 300`: it also ends once papers have arrived and none more
for 300 s, with those still `missing`. A paper the user says they uploaded that stays missing is in `paperbank review
list`, or was filed under another DOI. Without `--batch` it watches every batch until stopped.

## folders: Classify the library (the Topics page and its mind map)

The Topics page sorts papers into folders automatically. Folders made here come first and replace that for the papers in them:

    paperbank folder list                                  # hand-made folders, and `unfiled`: papers filed nowhere (id, title, year, tags)
    paperbank folder file 'Batteries/Cathodes' <id>...     # made as needed; levels joined by "/"; a filed paper moves
    paperbank folder apply @tree.json                      # many at once: {"Batteries": {"Cathodes": ["<id>"], "": ["<id>"]}, "Reviews": ["<id>"]}
    paperbank folder make 'Batteries/Anodes'               # an empty folder
    paperbank folder rename 'Batteries' 'Energy/Batteries'
    paperbank folder unfile <id>...                        # back to the automatic sorting; `folder remove PATH`: its papers go to the folder above, from the top back to automatic

To classify a library: read `folder list`, settle the folders with the user, then write one tree and `apply` it (all of it is
filed, or none when an id is wrong). `""` holds a folder's own papers. Automatic folders (in `paperbank topics`, those with no
`path`) cannot be renamed here; file their papers in a folder of the name you want. `apply --replace` drops every earlier filing, the user's own included: only when the user asks.

## links: Which papers cite each other

The Links view of Topics draws which library papers cite each other. Links are found by code, never by you: in the registry's reference lists and in the papers' own text.

    paperbank links list [<id>]                            # every link (from cites to), how it was found (list | text, with the page | hand), clusters, `unlinked` papers; or one paper's
    paperbank links missing [<id>] --limit 20              # works the library cites and does not hold, the most cited first; then `request add <doi>... --batch NAME`, `request open --batch NAME`
    paperbank links add <from> <to> --label 'same method'  # join two papers by hand, or label a found link
    paperbank links remove <from> <to>                     # takes a hand-made link away, hides a wrongly found one; `links restore` brings it back
    paperbank links place <id> 0 120                       # put a paper on the map (0 0 is the middle, a link is about 60 long); `links free <id>`
    paperbank links apply @edit.json                       # many at once: {"link": [{"from", "to", "label"}], "cut": [...], "clear": [...], "place": {"<id>": [x, y]}}

A hand-made link says two papers belong together for a reason; put the reason in the label. Every edit answers with `undo`, itself an edit for `links apply`. The same as MCP tools: `links_list`, `links_missing`, `links_add`, `links_apply`.

## zotero: Zotero, both ways

    paperbank zotero import [--from ~/Zotero]          # every PDF of the user's Zotero library, with its highlights, comments, drawings and notes
    paperbank zotero export --out paperbank-for-zotero.zip [<id>...]   # papers (all by default) with their marks and notes, for Zotero

Import only reads Zotero (its data directory, the folder holding zotero.sqlite). Each PDF is filed as a dropped one is: its Zotero DOI is tried first with the title check, and a paper whose DOI is not found is filed under its Zotero title, authors and year. Its annotations become the user's marks on the same spots, and the item's notes become comments pinned at the top of page 1. Running it again adds nothing twice. Imported papers are not analysed: run `paperbank analyse --pending` when the user wants that. Export writes a zip; tell the user to unzip it and, in Zotero, choose File, Import..., `paperbank.ris`, and "Copy files to the Zotero storage folder". The same as MCP tools: `zotero_import`, `zotero_export`.

Mendeley comes through Zotero: Mendeley's local database is encrypted, and Zotero's own importer (File, Import..., Mendeley Reference Manager (online import)) brings its papers, PDFs, highlights and notes. That step needs the user's Mendeley login, so ask the user to do it in Zotero (installing Zotero from zotero.org first if needed), then run `paperbank zotero import` and report what came in.

## ingest: Maintain

    paperbank ingest --analyse    # file new PDFs from inbox/, then analyse every pending paper
    paperbank review list         # what ingest could not settle
    paperbank review reopen <id>  # a library paper filed under the wrong DOI goes back to review/; then
    paperbank review resolve <id> --doi <correct doi> && paperbank ingest --analyse   # refiled, same id
    paperbank review resolve <id> --no-doi --title "Multiwfn Manual" --author "Tian Lu" --year 2026 --kind manual --version 2026.11.3 --url http://sobereva.com/multiwfn/
                                  # a manual, thesis, report or book with no DOI of its own: filed now, under that title

Ingest never files without a confirmed DOI. A PDF of 100+ pages whose DOI belongs to a much shorter paper, or appears only
on a "how to cite" page, goes to review/ (reason `page_count_mismatch` or `doi_only_on_citation_page`): file it with `--no-doi`.
    paperbank analyse --pending   # run the per-paper analysis on new papers
    paperbank doctor              # what is wrong and how to fix it
