<div align="center">

# paperbank

**The paper library you and your AI agent share.**

File every PDF once. Read it in a super smooth app that gives the page every pixel it can. Let your agent search, quote, cite and discuss it with you,
with every page number real and every citation from the DOI registry.

[![Release](https://img.shields.io/github/v/release/pakaLFZ/paperbank?label=desktop%20app&color=111)](https://github.com/pakaLFZ/paperbank/releases/latest) [![Licence: MIT](https://img.shields.io/badge/licence-MIT-111)](LICENSE) [![Python 3.10+](https://img.shields.io/badge/python-3.10%2B-111)](https://github.com/pakaLFZ/paperbank/wiki/Install-and-Configure) [![macOS | Windows | Linux](https://img.shields.io/badge/runs%20on-macOS%20%7C%20Windows%20%7C%20Linux-111)](#get-started) [![MCP](https://img.shields.io/badge/agents-CLI%20%2B%20MCP-111)](https://github.com/pakaLFZ/paperbank/wiki/For-AI-Agents)

[**Download the app**](https://github.com/pakaLFZ/paperbank/releases/latest) · [Install on a Mac](#install-on-a-mac) · [Get started](#get-started) · [Features](#features) · [For AI agents](https://github.com/pakaLFZ/paperbank/wiki/For-AI-Agents) · [Documentation](https://github.com/pakaLFZ/paperbank/wiki)

</div>

## Install on a Mac

| Step | Do this |
|---|---|
| **1. Download** | Get `paperbank_<version>_aarch64.dmg` from [the latest release](https://github.com/pakaLFZ/paperbank/releases/latest) (Apple Silicon), open it and drag **paperbank** to **Applications**. |
| **2. Allow it once** | Open paperbank. macOS says it could not verify the app, because it is not signed with a paid Apple Developer ID: click **Done**, then open **System Settings, Privacy & Security** and click **Open Anyway** next to paperbank. Or run `xattr -dr com.apple.quarantine /Applications/paperbank.app` in Terminal. |
| **3. First launch** | The app opens on **This device**, a library in `~/Documents/paperbank` (allow access to Documents when asked), and sets up everything it needs by itself in about 20 seconds. Nothing else to install. |
| **4. Optional: a server** | To also read a library on a server or cluster, add it in **Settings, Devices, Add device, An ssh host**. |

## Build on a Mac

You need Xcode's command line tools (`xcode-select --install`), [Rust](https://rustup.rs) and [Node.js](https://nodejs.org) 20 or later with [pnpm](https://pnpm.io/installation).

```sh
git clone https://github.com/pakaLFZ/paperbank && cd paperbank/web
pnpm install --frozen-lockfile
pnpm desktop:bundle    # src-tauri/target/release/bundle/dmg/paperbank_<version>_aarch64.dmg and bundle/macos/paperbank.app
```

The app is signed ad hoc as it is built, so a copy you build runs on your own Mac at once; on another Mac it needs step 2 above.

<br>

![The paperbank reader: a paper with highlights, and a note thread where the reader asks a question and the agent answers with the page it found](docs/images/reader-notes.png)

<p align="center"><sub>An agent highlighted the key sentence and explained it. You asked a follow-up in the margin; it answered with the page and figure it read.</sub></p>

## Why paperbank

Most researchers keep papers in one app, read them in another, and paste pieces into an AI chat to ask about them. The AI never sees your highlights, you can't easily check where its quotes came from, and every answer starts from scratch.

paperbank is one library for both of you. You read and mark up papers in a fast reader; your AI agent searches, reads and cites the same papers, and talks to you in the margins of the page.

| What you get | How it works |
|---|---|
| **An AI agent that works in your library** | Claude Code, Codex or any agent that can run a command or use MCP can search, read, cite and highlight your papers, reply under your notes, and take your reader to the page it means. |
| **Quotes you can check** | When the agent highlights or quotes a sentence, paperbank finds it on the page first; a quote it can't find is refused. Citations come from the paper's official DOI record, never from the AI. |
| **Super smooth, with the most room for the page** | The paper fills the window, with one thin row for title and tools. Zoom, pinch and scroll stay smooth, and a paper opens on its first page at once. |
| **Nothing lost behind your back** | paperbank deletes a file only when it is provably a copy of one you already have; anything doubtful waits for you to decide. Adding the same papers again never creates duplicates. |
| **Your papers on your machines** | Keep the library on your laptop, on a lab server or cluster, or both, and copy papers between them in the same window. |
| **Easy to move in** | Bring a Zotero library, or Mendeley through Zotero, with its highlights and notes on the same spots. |

## Features

| Area | Feature | What you get |
|---|---|---|
| **Filing** | Drop to add | Drop PDFs or whole folders on the Library, or into `inbox/`. Each is matched to its DOI, confirmed against the page text, and filed with a CSL-JSON record. |
| | Duplicates and supplements | Byte-identical copies and confirmed same-DOI copies are removed; an accepted manuscript gives way to its publisher version; Supporting Information is linked to its article. |
| | Documents without a DOI | Manuals, theses and reports are filed by stating their title, authors and year, once. |
| **Finding** | One search box | Titles, authors and the full text at once, with the page of every hit. `--exact` finds formulas and codes such as `Al(HCOO)3`. |
| | Topics | The library sorted into folders by topic automatically, shown as a mind map, an outline or folders. Rename, drag and make folders right on the map, or let your agent classify the papers; the rest stays automatic. Pins stay on top. |
| | Links | Which of your papers cite each other, found by themselves and drawn as a living graph: named clusters, springs you can tune, arrows, order by year. Join, label or hide links by hand or let your agent do it, and see the works your library cites but does not hold. |
| | Beyond the library | Search OpenAlex, walk citations forwards and backwards, and keep lists of papers to fetch. |
| **Reading** | Smooth at every step | A paper opens on a picture of its page at once; zoom and pinch follow the fingers frame by frame and sharpen once they lift; pans keep straight down a column; pages are drawn just ahead of where you scroll. |
| | Maximum page | The page runs edge to edge under one thin row of glass that is also the window's title bar; contents and notes slide in as panes and fold away; one or two pages side by side; find in the paper; dark mode. |
| | Citation cards | Point at `[14]` and the reference appears, formatted, with its DOI and a copy button. A paper already in your library opens in a new window with one click. |
| | Figure previews | Point at "Fig. 3" and the figure itself appears with its caption; click for full screen with zoom. |
| **Notes** | Marks | Highlight, underline, draw, mark an area, write on the page, pin a comment. Marks live beside the PDF, never inside it. |
| | Comments | Markdown with LaTeX, `@` links to other papers, attached files and images, a thread of replies from you and your agents. |
| | Notes page | Every note as a card with its quote and reference, searchable and filtered by colour, tag or thread. |
| | Export | The PDF with your marks as standard annotations, or your notes as Markdown with references. |
| **Zotero and Mendeley** | Move in, move out | Import a Zotero library with its highlights, comments, drawings and notes on the same spots, and Mendeley through Zotero; export papers with their marks for Zotero. From Settings with a progress bar, or by your agent with a built-in prompt. |
| **Citing** | 19 styles | Harvard, APA, Chicago, MLA, IEEE, Vancouver, Nature, Science, ACS, RSC, APS, AIP and more; BibTeX, RIS and CSL-JSON from the command line. |
| **Agents** | CLI and MCP | `search`, `read`, `cite`, `notes`, `invite`, `viewing`, `open`: one JSON envelope each, and every refusal names the command that fixes it. `paperbank mcp` serves the same as MCP tools. |
| | Grounded analysis | Optional per-paper analysis (question, claims, methods, measurements, limitations) where every quote is checked against its page. |
| **Desktop app** | macOS and Windows | Any number of devices: ssh hosts and folders on this computer. Copy papers between them, or sync two libraries both ways, notes included. `paperbank://` links open a paper at a page. |

## A closer look

**The Library.** Pinned papers first; one search over titles, authors and the full text.

![The Library: pinned papers first, then every paper with its authors and year](docs/images/library.png)

**Full-text search.** Matching papers, then every page that mentions your words.

![Search results for dispersion correction: matching papers, then every page in the text where the words appear](docs/images/search.png)

**Citation cards.** Point at a reference number to read it in your chosen style, formatted from the DOI registry.

<p align="center"><img src="docs/images/citation-card.png" width="640" alt="A citation card over the reference [14]: the formatted reference with its DOI and a copy button"></p>

**Notes.** Every quote, comment and reply across the library, as cards.

![The Notes page: highlighted quotes as cards with their comments and references](docs/images/notes.png)

**Topics.** Folders made from the papers themselves, or by you and your agent, shown as a mind map.

![The Topics map: the library in the middle, topic folders branching out to their papers](docs/images/topics.png)

**Dark mode**, with the paper's contents and its notes open beside the page.

![The reader in dark mode with the contents pane and a note open](docs/images/dark.png)

**New: Zotero and Mendeley.** Bring a Zotero library in with every highlight, comment, drawing and note on the same spot, bring Mendeley in through Zotero, or send papers out to Zotero with their marks. From Settings with a progress bar, or by your agent with the prompt built into Settings.

<p align="center"><img src="docs/images/zotero-settings.png" width="640" alt="Settings, Zotero and Mendeley: import from Zotero, the steps for Mendeley, export to Zotero with its progress bar, and a prompt for each to give an agent"></p>

Marks made in Zotero, as they land in paperbank: an underline and a highlight, each on the words it was made on.

![A page in paperbank with an underline and a highlight that were made in Zotero](docs/images/zotero-marks.png)

<sub>The papers shown are open-access arXiv preprints under CC BY 4.0, among them Valeeva et al., [A fast summation method for the DFT-D3 dispersion correction](https://arxiv.org/abs/2607.15103).</sub>

## How it compares

Reference managers keep your papers but were built for a person clicking; agents reach them through add-ons. AI research assistants answer questions but keep the papers, and the checking, on their side. paperbank is both a library you own and one your agent can run.

| | **paperbank** | **Zotero** | **Mendeley, Papers, Paperpile** | **NotebookLM, Elicit, SciSpace** |
|---|---|---|---|---|
| **What it is** | A library you and your agent share | Open-source reference manager | Commercial reference managers | AI research assistants |
| **How an agent works with it** | Built in: every action is a CLI verb with one JSON answer, or an MCP tool | Through community MCP servers | Through the vendor's own assistant, mostly on paid plans; Paperpile links to outside assistants | The assistant is the product |
| **The agent in your notes** | Highlights sentences, replies in your threads, sends *Show me* to a page | Not built in | Not built in | A chat beside the document |
| **Where a quote comes from** | Located on its PDF page by code; a claim with no located quote is dropped | — | The assistant's answer | Inline citations to passages; checking them is up to you |
| **Citation records** | The DOI registry only (Crossref, DataCite) | DOI lookup and site translators, editable by hand | Catalogue and import, editable by hand | Not a reference manager |
| **Where the library lives** | Your own server and your laptop, side by side in one window | Your computer, synced through zotero.org | The vendor's cloud, with desktop or web apps | The vendor's cloud |
| **Price** | Free, MIT licence | Free, open source; paid storage | A free tier (Mendeley) to paid plans | Free tiers to paid plans |

<sub>From each product's public pages and independent reviews, December 2026: [Zotero 8](https://www.zotero.org/blog/zotero-8/), [Zotero MCP servers](https://github.com/54yyyu/zotero-mcp), [Mendeley vs Paperpile](https://paperguide.ai/blog/mendeley-vs-paperpile/), [Paperpile alternatives](https://paperguide.ai/blog/paperpile-alternatives/), [AI research tools compared](https://www.toolworthy.ai/blog/best-ai-research-tools), [verifiable citations in AI literature tools](https://www.jenova.ai/en/resources/which-ai-tool-is-best-for-literature-reviews-with-verifiable-citations). Products change fast; open an issue if a row is out of date.</sub>

## Get started

| You want to | Do this |
|---|---|
| **Read and annotate** on macOS or Windows | Download the app from [Releases](https://github.com/pakaLFZ/paperbank/releases/latest): `.dmg` for Apple Silicon Macs ([Install on a Mac](#install-on-a-mac)), `.exe` for Windows. That is all you install: the app opens on a library on your computer and sets up what it needs (about 20 seconds). A library on a server is added in Settings, Devices. |
| **Run a library** on a server or laptop | Install the Python package from a checkout and point it at a folder (below), then see [Install and configure](https://github.com/pakaLFZ/paperbank/wiki/Install-and-Configure). |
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

## Documentation

The full manual is in the [wiki](https://github.com/pakaLFZ/paperbank/wiki):

| Page | What it covers |
|---|---|
| [Desktop app](https://github.com/pakaLFZ/paperbank/wiki/Desktop-App) | Devices, copying and syncing papers, building the app |
| [Install and configure](https://github.com/pakaLFZ/paperbank/wiki/Install-and-Configure) | The Python package and its config |
| [For AI agents](https://github.com/pakaLFZ/paperbank/wiki/For-AI-Agents) | Shell commands, MCP, [AGENTS.md](AGENTS.md) and [the skill](skills/paperbank/SKILL.md) |
| [Ingest](https://github.com/pakaLFZ/paperbank/wiki/Ingest) and [Data root](https://github.com/pakaLFZ/paperbank/wiki/Data-Root) | How PDFs are filed, and where everything lives |
| [Commands](https://github.com/pakaLFZ/paperbank/wiki/Commands) | Every command and its JSON answer |
| [Reader](https://github.com/pakaLFZ/paperbank/wiki/Reader) | Marks, comments, keys and Settings |
| [More](https://github.com/pakaLFZ/paperbank/wiki) | OpenAlex, remote opening, analysis, architecture, publishing |

Every behaviour is written down in [spec/](spec/README.md), and the code follows it.

## Licence

MIT. The optional PyMuPDF engine (`[pymupdf]`) is AGPL-3.0. Installing it is your choice, and
paperbank runs without it. Docling (`[docling]`) is MIT. The citation styles in `src/paperbank/styles/` are the CSL project's
(zotero.org/styles), CC BY-SA 3.0, unchanged; each file names its authors.
