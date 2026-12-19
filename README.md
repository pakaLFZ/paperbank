<div align="center">

# paperbank

**The paper library you and your AI agent share.**

File every PDF once. Read it in a fast, quiet reader. Let your agent search, quote, cite and discuss it with you,
with every page number real and every citation from the DOI registry.

[![Release](https://img.shields.io/github/v/release/pakaLFZ/paperbank?label=desktop%20app&color=111)](https://github.com/pakaLFZ/paperbank/releases/latest) [![Licence: MIT](https://img.shields.io/badge/licence-MIT-111)](LICENSE) [![Python 3.10+](https://img.shields.io/badge/python-3.10%2B-111)](#the-python-package) [![macOS | Windows | Linux](https://img.shields.io/badge/runs%20on-macOS%20%7C%20Windows%20%7C%20Linux-111)](#get-started) [![MCP](https://img.shields.io/badge/agents-CLI%20%2B%20MCP-111)](#for-ai-agents)

[**Download the app**](https://github.com/pakaLFZ/paperbank/releases/latest) · [Get started](#get-started) · [Features](#features) · [For AI agents](#for-ai-agents) · [Reference](#reference)

</div>

<br>

![The paperbank reader: a paper with highlights, and a note thread where the reader asks a question and the agent answers with the page it found](docs/images/reader-notes.png)

<p align="center"><sub>An agent highlighted the key sentence and explained it. You asked a follow-up in the margin; it answered with the page and figure it read.</sub></p>

## Why paperbank

Reference managers were built for a person clicking. Chat-with-PDF tools answer fast, but their quotes float free of the page. paperbank is a library where **your agent is a first-class user** and **nothing it writes can corrupt the record**.

| | |
|---|---|
| **Your agent works in the library, not beside it** | Every action is a command with one JSON answer, or an MCP tool. Agents see the page you are on, highlight sentences, reply in your note threads and send a *Show me* that scrolls you to the place. |
| **Every page number is real** | Citation records come only from the DOI registry (Crossref, DataCite). An analysis quote is located on its page by code, and a claim with no located quote is dropped. |
| **Your papers never move, never vanish** | A paper's id is the sha256 of its PDF. Nothing is deleted except a proven duplicate; every doubt waits in a review folder. |
| **Your machines, one window** | A library on a cluster over ssh and one on your laptop, side by side in the desktop app, copied and synced with all their notes. |

## Features

| Area | Feature | What you get |
|---|---|---|
| **Filing** | Drop to add | Drop PDFs or whole folders on the Library, or into `inbox/`. Each is matched to its DOI, confirmed against the page text, and filed with a CSL-JSON record. |
| | Duplicates and supplements | Byte-identical copies and confirmed same-DOI copies are removed; an accepted manuscript gives way to its publisher version; Supporting Information is linked to its article. |
| | Documents without a DOI | Manuals, theses and reports are filed by stating their title, authors and year, once. |
| **Finding** | One search box | Titles, authors and the full text at once, with the page of every hit. `--exact` finds formulas and codes such as `Al(HCOO)3`. |
| | Topics | The library sorted into folders by topic automatically, shown as a mind map, an outline or folders. Pins stay on top. |
| | Beyond the library | Search OpenAlex, walk citations forwards and backwards, and keep lists of papers to fetch. |
| **Reading** | A fast reader | The first page shows at once; zoom and pinch stay smooth; one or two pages side by side; contents with page numbers; find in the paper; dark mode. |
| | Citation cards | Point at `[14]` and the reference appears, formatted, with its DOI and a copy button. A paper already in your library opens in a new window with one click. |
| | Figure previews | Point at "Fig. 3" and the figure itself appears with its caption; click for full screen with zoom. |
| **Notes** | Marks | Highlight, underline, draw, mark an area, write on the page, pin a comment. Marks live beside the PDF, never inside it. |
| | Comments | Markdown with LaTeX, `@` links to other papers, attached files and images, a thread of replies from you and your agents. |
| | Notes page | Every note as a card with its quote and reference, searchable and filtered by colour, tag or thread. |
| | Export | The PDF with your marks as standard annotations, or your notes as Markdown with references. |
| **Citing** | 19 styles | Harvard, APA, Chicago, MLA, IEEE, Vancouver, Nature, Science, ACS, RSC, APS, AIP and more; BibTeX, RIS and CSL-JSON from the command line. |
| **Agents** | CLI and MCP | `search`, `read`, `cite`, `notes`, `invite`, `viewing`, `open`: one JSON envelope each, and every refusal names the command that fixes it. `paperbank mcp` serves the same as MCP tools. |
| | Grounded analysis | Optional per-paper analysis (question, claims, methods, measurements, limitations) where every quote is checked against its page. |
| **Desktop app** | macOS and Windows | Any number of devices: ssh hosts and folders on this computer. Copy papers between them, or sync two libraries both ways, notes included. `paperbank://` links open a paper at a page. |

## A closer look

<table>
<tr>
<td width="50%"><img src="docs/images/library.png" alt="The Library: pinned papers first, then every paper with its authors and year"><br><sub><b>The Library.</b> Pinned papers first; one search over titles, authors and the full text.</sub></td>
<td width="50%"><img src="docs/images/search.png" alt="Search results for dispersion correction: matching papers, then every page in the text where the words appear"><br><sub><b>Full-text search.</b> Matching papers, then every page that mentions your words.</sub></td>
</tr>
<tr>
<td><img src="docs/images/citation-card.png" alt="A citation card over the reference [14]: the formatted reference with its DOI and a copy button"><br><sub><b>Citation cards.</b> Point at a reference number to read it in your chosen style.</sub></td>
<td><img src="docs/images/notes.png" alt="The Notes page: highlighted quotes as cards with their comments and references"><br><sub><b>Notes.</b> Every quote, comment and reply across the library, as cards.</sub></td>
</tr>
<tr>
<td><img src="docs/images/topics.png" alt="The Topics map: the library in the middle, topic folders branching out to their papers"><br><sub><b>Topics.</b> Folders made from the papers themselves, as a mind map.</sub></td>
<td><img src="docs/images/dark.png" alt="The reader in dark mode with the contents pane and a note open"><br><sub><b>Dark mode</b>, with the paper's contents and its notes.</sub></td>
</tr>
</table>

<sub>The papers shown are open-access arXiv preprints under CC BY 4.0, among them Valeeva et al., [A fast summation method for the DFT-D3 dispersion correction](https://arxiv.org/abs/2607.15103).</sub>

## How it compares

| | paperbank | A typical reference manager | A chat-with-PDF tool |
|---|:---:|:---:|:---:|
| An agent can drive every action from a shell | ✓ | | |
| Agent replies live in your note threads, on the page | ✓ | | |
| Quotes located on the PDF page by code | ✓ | | |
| Citation records only from the DOI registry | ✓ | partly | |
| Library files on your own machines | ✓ | ✓ | |
| Library on a remote server, read from a laptop | ✓ | | |
| Free and open source | ✓ | some | |

## Get started

| You want to | Do this |
|---|---|
| **Read and annotate** on macOS or Windows | Download the app from [Releases](https://github.com/pakaLFZ/paperbank/releases/latest): `.dmg` for Apple Silicon Macs, `.exe` for Windows. Add a device in Settings: an ssh host running paperbank, or a folder on this computer. |
| **Run a library** on a server or laptop | Install the Python package from a checkout and point it at a folder (below). |
| **Give it to your agent** | Point the agent at [AGENTS.md](AGENTS.md) and the skill [skills/paperbank/SKILL.md](skills/paperbank/SKILL.md), or run `paperbank mcp`. |

```bash
git clone https://github.com/pakaLFZ/paperbank && cd paperbank
python3 -m venv .venv && .venv/bin/pip install -e '.[docling,pymupdf,cite]'
.venv/bin/paperbank init --root ~/papers --mailto you@example.org

cp ~/Downloads/*.pdf ~/papers/inbox/
.venv/bin/paperbank ingest                       # file them by DOI
.venv/bin/paperbank search 'dispersion correction'
.venv/bin/paperbank                              # open the reader in your browser
```

---

# Reference

Everything below is the full manual: what each form does, every command, the data layout and what ingest decides. A person or an agent given only this README and `--help` can run paperbank on their own papers.

The same library comes in three forms, built from one source:

| Form | For | Start with |
|---|---|---|
| **A desktop app** (Windows, macOS) | Reading libraries on ssh hosts and on your own computer in one window, and copying papers between them | [The desktop app](#the-desktop-app) |
| **A Python package and command line** | Running a library on a server or a laptop: ingest, search, read, cite, analyse; and the reader in a browser | [The Python package](#the-python-package) |
| **Tools for AI agents** | Every action as a CLI verb with one JSON answer, and as MCP tools | [For AI agents](#for-ai-agents) |

What a paper, a note or a citation is, is the same in all three, because the app and the browser show the same web app and talk to the same server.

## The desktop app

The app is the reader in its own window. Its title row is the page's own top row, with the minimise, maximise and close buttons in it. A device picker in that row chooses which library the window shows:

| Device | What it is |
|---|---|
| **An ssh host** | A library on a server. The app starts or finds `paperbank serve` there and forwards it here with your own `ssh` and key |
| **A folder on this computer** | A library on this computer (`~/Documents/paperbank` by default), served by a pip-installed paperbank |

Devices are added, edited and removed in Settings, Devices; there can be any number. A paper copies from one device to another whole, with its notes, from its row in the Library, and Sync copies every paper one library lacks, one way or both; nothing is ingested or analysed again. Agents on the host move the window with `paperbank open <id> --page N`, and `paperbank://read/<id>?page=N` links open it at a place.

![The desktop app on Windows: the Library of a library on an ssh host, with the device picker in the title row](docs/images/home.png)

Download it from [Releases](https://github.com/pakaLFZ/paperbank/releases/latest), or build it from a checkout, with Node, pnpm, stable Rust and the platform's [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/):

```sh
cd web
pnpm install --frozen-lockfile
pnpm desktop:build        # a portable binary: src-tauri/target/release/paperbank(.exe)
pnpm desktop:bundle       # or an installer for this platform
```

The devices are kept in `connection.json` in the app's config folder (`%APPDATA%/org.paperbank.desktop/` on Windows, `~/Library/Application Support/org.paperbank.desktop/` on macOS), written by Settings:

```json
{
  "devices": [
    {"id": "cloud", "name": "Cloud", "kind": "ssh", "host": "cluster.example.org", "user": "me", "key": "~/.ssh/id_ed25519"},
    {"id": "local", "name": "This device", "kind": "local", "root": "~/Documents/paperbank", "paperbank": "paperbank"}
  ]
}
```

A file in the older form `{"cloud": {...}, "local": {...}}` is read as these two devices. An ssh host needs paperbank on the login shell's `PATH` and its host key in `~/.ssh/known_hosts` (the app's setup guide can add it); a folder on this computer needs `pip install "paperbank[pymupdf,cite]"`.

- What it must do: [spec/app/desktop.md](spec/app/desktop.md), [spec/app/settings.md](spec/app/settings.md).

## The Python package

```bash
python3 -m venv .venv
.venv/bin/pip install -e '.[docling,pymupdf,cite]'
.venv/bin/paperbank init --root /path/to/data --mailto you@example.org
```

paperbank is not on PyPI yet; install it from a checkout. Python 3.10 or later, on Linux, macOS or Windows.

```bash
paperbank ingest                                  # file every PDF dropped in <root>/inbox/
paperbank search 'linker rotation barrier'        # ranked pages
paperbank read 3fa9c1 --pages 1-4                 # page-tagged text
paperbank cite 3fa9c1 --as bibtex
paperbank                                         # the reader, in your browser
```

Every command prints one JSON object and nothing prompts. The full reference follows below: [Install](#install), [The data root](#the-data-root), [What ingest does](#what-ingest-does), [Commands](#commands), [The reader](#the-reader).

## For AI agents

An agent in a shell uses the same commands. It reads what you have open, shows you a place, answers your notes and moves the desktop app:

```bash
paperbank viewing                         # the paper, page and words you have open
paperbank invite 3fa9c1 'a sentence'      # a notification; Show me scrolls there
paperbank notes reply <note id> 'text'    # an answer in the note's thread, shown at once
paperbank open 3fa9c1 --page 4            # the desktop app goes there, else your browser opens
paperbank mcp                             # the same as MCP tools on stdin/stdout; from elsewhere: ssh <host> paperbank mcp
```

An agent starts at [AGENTS.md](AGENTS.md) and the skill [skills/paperbank/SKILL.md](skills/paperbank/SKILL.md).

## How it is built

| Component | What it owns |
|---|---|
| **core** (`src/paperbank`: `doi`, `match`, `csl`, `query`, `policy`, `analyse/verify` ...) | Values in, values out: no paths, network or printing |
| **library** (`store`, `ingest`, `index`, `resolver`, `transfer`, `portable`) | The data root: filing, the index, bundles between libraries, what differs on Windows |
| **server** (`serve`, `notes/`) | The reader's HTTP routes, notes, the event stream, agents' attention |
| **CLI and MCP** (`cli/`) | One JSON envelope per command; `paperbank mcp` |
| **reader** (`web/`) | The web app (React, pdf.js), built into `src/paperbank/web` |
| **desktop shell** (`src-tauri/`) | Tauri v2: the window, the ssh forward, the local server, deep links |

## Specifications

Every behaviour is written down as the user asked for it, one topic a file, in [spec/](spec/README.md): the demand in the user's words, what a person sees, the designs that were rejected, and the tests that hold it. Code follows the spec.

| Folder | Covers |
|---|---|
| [spec/reader/](spec/README.md) | The panels, marks and comments, rendering and zoom, page numbers, links, agent highlights and attention |
| [spec/library/](spec/README.md) | The Library's layout, paper actions, topics and pins, search, drop to add |
| [spec/comments/](spec/README.md) | Mentions and attachments in comments |
| [spec/app/](spec/README.md) | The desktop app, opening pages from a remote machine, Settings |


## Install

```bash
python3 -m venv .venv
.venv/bin/pip install -e '.[docling,pymupdf,cite]'   # Docling is the default text engine, PyMuPDF the fallback
.venv/bin/paperbank init --root /path/to/data --mailto you@example.org
.venv/bin/paperbank doctor
```

The config is resolved from `$PAPERBANK_CONFIG`, then `./paperbank.json`, then
`~/.config/paperbank/config.json`. Keys:

| key | default | meaning |
|---|---|---|
| `root` | required | the data root |
| `mailto` | null | contact address sent to Crossref (polite pool) |
| `engine` / `fallback_engine` | `docling` / `pymupdf` | text engines, tried in order |
| `engine_timeout_s`, `engine_threads` | 600, 8 | per-file limit and CPU threads for the engine |
| `ingest_jobs` | 5 | papers whose text extraction and DOI lookup run at once; PDFs that land in `inbox/` during a run join it; filing stays one at a time |
| `openalex_key_file` | null | file holding an OpenAlex API key, used only after the free budget answers 429 (`$OPENALEX_API_KEY` wins) |
| `port` | 8890 | `serve` port, bound to 127.0.0.1 |
| `pi` | `{"bin": "pi", "model": "matsci/deepseek-v4-flash", "thinking": "low", "jobs": 16, "timeout_s": 1800}` | analysis agent; `jobs` sessions at once |

## The data root

```
inbox/                     drop <name>.pdf (+ optional <name>.json sidecar); dotfiles are ignored
library/<aa>/<sha256>/     paper.pdf pages.txt record.json crossref.json analysis.json tags.json events.jsonl
review/<sha256>/           anything ingest could not settle, with reason.json
by-name/                   symlinks FirstAuthor_Year_Journal_Short-title_<sha8>.pdf
policy/policy.json         what counts (see `paperbank schema policy`)
index.db                   SQLite FTS5 index, rebuildable with `paperbank reindex --full`
log/                       ingest.jsonl analyse.jsonl reads/ pi/
requests/<batch>.json      papers wanted in the library, one file per batch
notes/notes.db, shots/     the reader's notes, threads and reading positions, and pictures of marked areas
trash/<sha256>/            papers deleted in the reader, whole; move one back to library/<aa>/ and run `paperbank reindex`
cache/pages/<aa>/<sha256>/ a picture of each page (<n>.jpg) the reader shows until it has drawn the page; deletable
openalex/                  runs/<UTC time>-<action>.json, works.json: every OpenAlex work found, by OpenAlex id
```

### Upload contract

1. Write `inbox/.<sha256>.pdf.part`.
2. Check the sha256 on the receiving side.
3. Rename it to `<sha256>.pdf`.

Any name ending in `.pdf` that does not start with a dot is picked up. The optional sidecar
`<name>.json` carries `{"source_name", "downloaded_at", "host_url"}`. A `"doi"` key in the
sidecar forces that DOI, without the title check.

## What ingest does

| incoming | outcome |
|---|---|
| bytes already in the library or review (same sha256) | incoming deleted |
| DOI on page 1–2 (or in the file name); registry title matches the page text at `title_match_min` | added |
| same confirmed DOI as a library paper, page count within `duplicate_pages_diff_max` | incoming deleted; its sha256, size, pages and name recorded in the paper's `events.jsonl` |
| same confirmed DOI as a library paper, page count further apart | `review/` (`doi_duplicate_different_length`) |
| accepted manuscript of a paper already present | incoming deleted |
| publisher version of a manuscript already present | added, manuscript deleted |
| page 1 says Supporting Information: `si_patterns` at its start, or `si_line_patterns` ("Supplementary Materials for", "Electronic Supplementary Information", "This PDF file includes") at the start of any of its first `si_line_window` lines | added as `supporting-information`, linked to its article by DOI; held unlinked until the article arrives |
| file name marks a supplement (`si_filename_patterns`: `_sm`, `_si_001`, `MOESM1_ESM`, `-sup-0001`, `mmc1`) and its DOI is already filed | added as `supporting-information` of that paper |
| sidecar `{"supplement_of": "<library id>", "doi": "<the article's DOI>"}`, or `review resolve <id> --supplement-of <library id>` | added as `supporting-information` of that paper |
| no DOI, unconfirmed DOI, or text extraction failed | `review/`, never deleted |
| a long document (see below) under a confirmed DOI that is not its own | `review/` (`page_count_mismatch` or `doi_only_on_citation_page`) |

The citation record (`record.json` → `csl`) comes only from the DOI registry, through doi.org
content negotiation, which covers Crossref and DataCite. Other identifiers fall back as follows:
- arXiv ids resolve with the `[manubot]` extra;
- otherwise a Crossref title query, confirmed against the page text.

Publisher cover pages (IOP, Taylor & Francis) list other papers under "You may also like", "Related
content" or "Recent citations". Ingest reads pages 1–2 cut at that heading (`related_block_patterns` in the
policy), so neither a DOI nor a title from that box can resolve or confirm a paper; DOIs right after the cover
page's own "To cite this article:" line (`cite_line_patterns`) are tried first.

A software manual, thesis or report prints the DOI and title of the paper it asks readers to cite, so the registry
confirms that paper's record for it. A PDF of at least `long_document_pages` pages (policy, default 100) goes to
`review/` instead of being filed when either holds:
- it has more than `registry_pages_ratio_max` (default 3) times the pages of the registry record (`page` range or
  `number-of-pages`): `page_count_mismatch`;
- every page that carries the record's DOI also says how to cite it (`cite_page_patterns`, e.g. "how to cite",
  "must be cited"): `doi_only_on_citation_page`.

This check runs before the duplicate check, so such a PDF never replaces or is deleted as a copy of the paper it
cites. A DOI given with `review resolve --doi` skips it.

### Documents without a DOI

Ingest never files a PDF without a confirmed DOI. A document with no DOI of its own is filed from `review/` by
stating its metadata; it is filed at once, with its page text, index entry and by-name link:

```
paperbank review resolve <id> --no-doi --title "Multiwfn Manual" --author "Tian Lu" --year 2026 \
    --kind manual --version 2026.11.3 --url http://sobereva.com/multiwfn/
```

| flag | CSL-JSON |
|---|---|
| `--title` (required) | `title` |
| `--author` (repeat in order; omitted: no author) | `author`: `"Given Family"` or `"Family, Given"`; one word is a family name |
| `--year` (required) | `issued` |
| `--kind <any word>` | `thesis`, `report`, `book` keep that `type`; any other kind is `type` `document` with the kind as `genre` (`manual` → `Manual`, BibTeX `@manual`; `lecture` → `Lecture`); omitted: `document` |
| `--version` | `version` (a book's `edition`) |
| `--url`, `--publisher` | `URL`, `publisher` (a thesis's university) |

The record carries no `DOI`, its `resolution.method` is `stated-no-doi` and `resolution.review_reason` keeps the
review reason (for a reopened paper, the DOI it was filed under). Its id stays the sha256 of the PDF.

A paper filed under the wrong DOI is corrected in three steps; its id stays the sha256 of the PDF:

```
paperbank review reopen <library id>                 # back to review/: record, by-name link and index entry go
paperbank review resolve <id> --doi <correct doi>    # requeue with the right DOI
paperbank ingest --analyse                           # refile, and redo the analysis made under the wrong title
```

When the document has no DOI of its own, the second step is `review resolve <id> --no-doi ...` (above) and no
ingest is needed.

## Commands

```
paperbank ingest [--dry-run] [--analyse [--jobs 16]]   # --analyse: then `analyse --pending`
paperbank filter --query '{"author": "Kitagawa", "year": {"gte": 2015}, "tags": {"all": ["mof"]}}' --json id,title,year
paperbank search 'linker rotation barrier' [--in pages|meta|claims] [--where '<filter>'] [--limit 20]
paperbank search 'Al(HCOO)3' --exact            # trigram substring search for formulas and codes
paperbank read <id> --pages 1-5                 # ≤ 40 KB per call; follow "next" until null
paperbank show <id>
paperbank                                      # the reader in your browser: search, read, annotate, review notes
paperbank open [<id>] [--page N]               # the reader (at that paper) in your browser through VS Code or your ssh session
paperbank notes search|show|reply|watch|export|highlight # the reader's notes and threads (see The reader)
paperbank cite <id>... | --query '<filter>'  --as bibtex|ris|csl-json|text [--style harvard-cite-them-right]
paperbank refs <id>                             # references in the library, and papers citing it
paperbank tags list | add <id> <tag> | remove <id> <tag> | promote [--apply]
paperbank analyse <id>... | --pending | --stale | --parked  [--jobs 16]
paperbank review list | resolve <id> --doi <doi> | discard <id> --confirm | reopen <library id>
paperbank review resolve <id> --supplement-of <library id>   # file a review item as a supplement of that article
paperbank review resolve <id> --no-doi --title T [--author A ...] --year Y [--kind <kind>]
                         [--version V] [--url U] [--publisher P]   # file a document that has no DOI
paperbank link-si <si-id> <parent-id>
paperbank reindex [--full]
paperbank backup --to <dir>
paperbank doctor
paperbank serve [--port 8890] [--ensure]
paperbank schema analysis|record|envelope|query|policy
paperbank openalex search '<query>' ['<query>'...] [--per-query 25] [--year-from 2015] [--grep '<regex>']
paperbank openalex cites|refs|find <W-id | DOI | title>... [--limit 1000] [--grep '<regex>'] [--no-log]
paperbank request add <W-id | DOI | title>... --batch <name> [--reason '...'] [--note '...']
paperbank request list [--batch <name>] | open --batch <name> [--limit 50] | drop [<W-id | DOI>...] --batch <name>
```

An id is the sha256 or any unique prefix of at least 4 hex characters. `--json a,b` keeps only
those fields in list results. `--format pretty` indents.

Output:

```json
{"ok": true, "command": "filter", "data": {...}, "warnings": []}
{"ok": false, "command": "show", "error": {"code": "unknown_id", "missing": "...", "fix": "paperbank filter ..."}}
```

A refusal exits with status 2. Every refusal names what was missing and the command that supplies it.

## Searching outside the library: OpenAlex

`paperbank openalex` searches the OpenAlex catalogue, not the library. `search` runs every query in parallel;
`cites` lists every work citing the seeds (forward hop); `refs` lists the seeds' references (backward hop);
`find` resolves a DOI or title to its OpenAlex record. Each work comes back with `id` (OpenAlex), `year`,
`cited`, `doi`, `title`, `abstract`, `references`, `origin` (the queries or seeds that found it) and `paperbank`
(the library id when its DOI is already in the library, else null). Works are sorted by how many queries or
seeds found them, then by citations.

Every run is recorded under `<root>/openalex/`: `runs/<UTC time>-<action>.json` holds the run, and
`works.json` folds every run into one record per OpenAlex id with the runs that found it. These are search
history, never library papers: a paper joins the library only as a PDF through `ingest`.

Requests go out without a key, on OpenAlex's free budget shared by everyone on the same IP. When OpenAlex
answers 429 (budget used up) or 401 (paging past the first page needs a key), the rest of the run sends the key from `$OPENALEX_API_KEY` or `openalex_key_file`, and the
result says `"keyed": true`.

## Requesting papers

`paperbank request` keeps papers wanted in the library in named batches (`<root>/requests/<batch>.json`), so
an agent can ask for the PDFs it cannot fetch. `add` resolves each id, DOI or title through OpenAlex and queues
it with an optional reason. `list` shows each batch with every paper `pending` or `received`: received means a
library paper now has that DOI, so uploading the PDF and running `ingest` settles it. `open --batch <name>` sends
the publisher page of every pending paper (doi.org, or the OpenAlex page when there is no DOI) to your browser.
In a VS Code terminal it goes through your VS Code window, all in one request: VS Code opens them one after another and the command returns when all are open. If VS Code asks whether to open an external site, choose to trust doi.org once. In a plain ssh terminal each page goes through your session's `folio opener` as the reader's `http://localhost:8890/go?to=<page>`, which sends the browser on to the publisher (serve starts if needed; set up as in Opening a paper from a remote machine). `drop` removes papers from a batch, or the whole batch when no
paper is named.

## The reader

`paperbank` with no command opens the reader in your browser (through VS Code or your ssh session, as `paperbank open` does). It is a
web app served by `paperbank serve` on 127.0.0.1, with three places:

| place | what it does |
|---|---|
| Library (`/`) | one search over titles, authors and abstracts, and over the full text with the page of each hit; with no search, every paper, last read or annotated first. Pointing at a paper shows delete, rename and cite at the row's right end: delete asks first (and offers to delete the paper's notes too) and moves the paper's folder to `<root>/trash/<id>/`; rename edits the full title in place, kept in `notes.db` (an empty title brings back the registry's); cite shows the formatted reference and copies it, BibTeX or RIS |
| Reader (`/read/<id>?page=N&note=<note id>&find=<words>`) | the PDF (pdf.js), one page or two side by side, its contents, find in the paper, the citation (top row), and the marks below; reopens at the page last read |
| Notes (`/notes?q=<words>`) | every note as a card: an area's picture or the commented words under their marker colour, the comment, the tags and the reference (`Peksa et al. 2015, p. 4`); one search over quotes, comments, replies, tags and references; filters by colour, tag, commented, deleted |

Marks, each kept in `<root>/notes/notes.db` (never in the PDF, whose bytes are its id):

| tool | key | makes |
|---|---|---|
| (the plain cursor) | V, Esc | select words: a bar offers a colour (highlight), underline, comment (C), copy with reference; click a mark to select it |
| Highlight, Underline | H, U | every selection becomes that mark at once |
| Draw | P | pen strokes; strokes within 1.4 s are one note, with a picture of the area |
| Erase | E | press or drag over a mark to remove it; on a drawing, only the stroke under it |
| Mark an area | R | a box over a figure, an equation or a table; its picture is kept and the comment box opens |
| Write on the page | T | words in the marker colour, drawn on the page itself |
| Pin a comment | N | a comment at a spot |

Highlights, underlines, drawings and words on the page are marks on the page; areas, commented words and pinned
comments are notes, and only notes are listed in the notes panel and on the Notes page. The eye button hides every mark.
Every write shows at once and reaches the server after: a new mark, its comment box, a sent comment, a delete.

A comment is Markdown with LaTeX (`$E_\mathrm{ads}$`, `$$...$$`), previewed as it is typed: away from the cursor's line
the marks fold away, math is typeset and images show. Enter sends, Shift+Enter starts a new line, Esc leaves the mark
without one, and a click elsewhere keeps what was typed. `@` searches the library and links a paper
(`[@Alpha 2020](/read/<id>)`, opened in the reader with a click). Files are attached with the paperclip, by pasting or
by dropping them; each is kept once under its sha256 in `<root>/notes/files/` and images show in place. An opened note saves its comment as it is edited and holds a thread of replies, the reader's and
agents'. Colours are plain; the last ones picked come first, and any other comes from the picker. Hovering a link in
the paper (a citation, a figure, an equation) shows where it leads; following one leaves a Back button. Download gives
the PDF with the marks written in as standard PDF annotations (Highlight, Underline, Ink, FreeText, Square, Text, each
with its comment and thread), the notes as Markdown, or the original. Ctrl+F finds in the paper, Ctrl+wheel and
Ctrl+=/- zoom, Ctrl+0 fits the width, `/` focuses a search field. A paper opens on a picture of its page at once, and a
zoom scales what is on screen in the same frame and sharpens it once the gesture stops; with the `[pymupdf]` extra,
`serve` keeps a picture of every page under `<root>/cache/pages/` and draws page 1 of every paper in the background.

PDFs dropped on the Library page, files or whole folders, are uploaded (one row each under the dropped file name, a
grey fill showing the upload), written into `inbox/` and filed by `paperbank ingest`; the papers added are then analysed.
A dropped PDF whose DOI is not found is filed without one, titled by its PDF title or its file name. The gear at the top row's right end opens Settings (with a switch for centring pages after a zoom out), where the citation format of the Cite menu is chosen among 19 styles (Harvard, APA,
Chicago, MLA, IEEE, Vancouver, AMA, Nature, Science, Cell, ACS, RSC, Angewandte, APS, AIP, Elsevier, Springer), each
shown on one built-in paper ("Attention is all you need", Vaswani et al. 2017); `paperbank cite --as text --style <key>` takes the same keys (`src/paperbank/citestyles.py`).

Agents read and answer notes from the command line; the reader shows their replies at once:

```
paperbank notes search ['words'] [--paper ID] [--tag T] [--color #rrggbb] [--kind K] [--commented] [--deleted]
paperbank notes show <note id>                   # the note, its reference and its thread
paperbank notes reply <note id> 'text' [--as A]  # a reply in the thread (A defaults to agent; 'user' is the reader)
paperbank notes watch [--once] [--after SEQ]     # one JSON line per thing the reader did: note, edit, message, delete
paperbank notes export <paper id>                # the paper's notes as Markdown, each quote with its reference
paperbank notes highlight <paper id> 'sentence' ['sentence'...] [--page N] [--color #rrggbb] [--comment 'why'] [--tag T] [--as A]
paperbank viewing                                   # the paper and page open in the reader, and the words selected there
paperbank invite <paper id> ['sentence'] [--page N] [--text 'why'] [--as NAME] [--wait] [--timeout S]
paperbank invitations [--pending]
                                                 # highlight each sentence, copied from paperbank read, where it stands in the PDF
```

The web app's source is `web/` (React, pdf.js, CodeMirror); `cd web && pnpm install && pnpm build` writes it into
`src/paperbank/web`, which the package ships, so running paperbank needs no Node.

## Publishing

The wheel carries the built web app, so build it first; `tests/test_cli.py` fails when it is missing.

```bash
cd web && pnpm install && pnpm build && cd ..
.venv/bin/pytest -q
python -m pip install build twine
python -m build                  # dist/paperbank-<version>.tar.gz and dist/paperbank-<version>-py3-none-any.whl
python -m twine check dist/*
python -m twine upload dist/*    # PyPI credentials or a trusted-publisher token
```

The version lives in `src/paperbank/__init__.py` only. The source archive also carries `spec/`, `skills/`, `tests/`
and the web app's source.

## Opening a paper from a remote machine

From your own machine, with no VS Code and no ssh config, install paperbank there (it needs only Python 3.10 and
jsonschema) and run:

```
paperbank connect <user>@<ssh-host>
```

It starts or finds `paperbank serve` on the host over ssh, forwards its port to this machine, opens the reader in this
machine's browser and keeps the forward until Ctrl-C. When the forward drops (laptop asleep, network change), run it
again. It is folio's `folio connect`.

`paperbank open [<id>] [--page N]` opens the reader (at that paper) in your browser when paperbank runs on a machine you reach through VS
Code (Remote-SSH or a tunnel), from any shell on it, and checks that the page loaded. It is folio's `folio open`
mechanism:

- `serve` starts in the background if it is not running.
- The server opens a fresh loopback port for this open (`POST /api/open-port`), because a forward VS Code already
  holds for a port is often dead: it accepts and relays nothing.
- paperbank asks VS Code through its command-line socket (`POST /` with `{"type": "openExternal", "uris": [URL]}`;
  only `200 OK` counts), which forwards the port and opens the page on your machine. The socket in
  `VSCODE_IPC_HOOK_CLI` is asked first, then every `vscode-ipc-*.sock` in its folder and in `$XDG_RUNTIME_DIR`,
  newest first; dead sockets are passed over and the first answer decides. Each answer is waited for at most 5 s.
- The browser's page load on that port is waited for (6 s), then on a second fresh port (4 s).

Answers: `"loaded": true` with the URL; `no_vscode_window` (no VS Code accepted: open the printed address yourself);
`not_loaded` (VS Code accepted but no browser loaded the page: the refusal gives the `ssh -L` line). Over ssh, when
VS Code does not open it, `folio opener` is asked as below.

In a plain ssh terminal (no `VSCODE_IPC_HOOK_CLI`, `TERM_PROGRAM` not `vscode`) VS Code is not asked. paperbank
asks `folio opener` on your machine at once, through the session's return channel (`~/.folio/opener.json` on this
machine holds its port and secret, shared with folio and tabula), to open `http://localhost:8890/...`. Answered: the
envelope says `"opened": "through your ssh session"`. Not answered: refusal `no_session_opener`, whose fix is the
one-time setup on your machine: run `folio opener setup <ssh-host>` once, keep `folio opener` running, and give the
host's block of `~/.ssh/config` `LocalForward 8890 127.0.0.1:8890` and the `RemoteForward <port> 127.0.0.1:4329` it
prints, then reconnect. The refusal says which of three things failed: this machine has no `~/.folio/opener.json`;
nothing listens on the channel port (the session carries no `RemoteForward`); or the port listens and `folio opener`
does not answer (it is not running on your machine, or another ssh session holds that port). Its `links` open the
page by hand meanwhile.

Run by a person in a terminal (stdout is a tty), `open` and `request open` print what tabula prints instead of the
envelope: each address alone on its own line, ready to click, then one line on what happened, and on a refusal why and
the setup lines. Pipes and agents get the JSON envelope.

## Analysis

`analyse` runs four [pi](https://github.com/badlogic/pi-mono) sessions per paper:
- core: question, claims, tags, summary;
- methods: methods and materials;
- measurements;
- context: limitations and relations.

Each session must read every page through `paperbank read`. A session that did not is rejected.
Coverage is checked against paperbank's own read log and against pi's tool-call log.

Code then verifies the output:
- every quote is located on its page (normalised for ligatures, hyphenation and dashes) and stored
  as `{page, start, end}`;
- claims, measurements, limitations and relations with no located quote are dropped;
- a measurement's value must appear in its quote;
- relations must point at a DOI in the registry reference list;
- items the agent itself answered "no" for in its verification step are dropped.

An analysis records its prompt and policy digests. `analyse --stale` finds the ones that a later
prompt or policy would judge differently.

## Licence

MIT. The optional PyMuPDF engine (`[pymupdf]`) is AGPL-3.0. Installing it is your choice, and
paperbank runs without it. Docling (`[docling]`) is MIT. The citation styles in `src/paperbank/styles/` are the CSL project's
(zotero.org/styles), CC BY-SA 3.0, unchanged; each file names its authors.
