# Product Marketing Context

**Document version:** v4
**Last updated:** 2026-12-20

## Product Overview
**One-liner:** The paper library you and your AI agent share.
**What it does:** paperbank files every PDF under the sha256 of its bytes with a citation record from the DOI registry, page-tagged text and a full-text index. You read, mark and comment in a fast reader (desktop app or browser); an AI agent reads, searches, cites, highlights and answers your notes in the same library, through a CLI with one JSON answer per command or as MCP tools.
**Product category:** Reference manager and PDF reader for researchers, built for AI agents.
**Product type:** Open-source software (Python package and CLI, web reader, Tauri desktop app for macOS and Windows).
**Business model:** Free, MIT licence.

## Target Audience
**Target users:** Researchers in computational and experimental science who keep hundreds of papers, work on a remote server or cluster as well as a laptop, and already use AI coding agents (Claude Code, Codex) in a terminal.
**Decision-makers:** The researcher themself; a lab may adopt a shared library on a group server.
**Primary use case:** One library of papers that both the researcher and their agent can read, search, cite and annotate, with every citation and quote traceable to the PDF page.
**Jobs to be done:**
- File a folder of downloaded PDFs with correct metadata, without hand-editing records or fearing duplicates.
- Let an agent find, quote and cite the right page while writing or planning a study, and show me the place.
- Read, mark and discuss a paper with the agent in the margin instead of in a separate chat window.
**Use cases:**
- Literature review run by an agent: search the library, read pages, answer in note threads, request missing papers.
- Writing: `paperbank cite --as bibtex` in 19 citation styles from registry records.
- A library on an HPC login node read from a laptop through the desktop app over ssh.

## Problems & Pain Points
**Core problem:** Reference managers were built for a person clicking; AI agents cannot drive them reliably, and chat-with-PDF tools produce quotes and metadata nobody can verify.
**Why alternatives fall short:**
- Reference managers (Zotero, Mendeley, Paperpile): GUI-first; an agent gets no stable command surface, and metadata is often scraped or typed by hand.
- Chat-with-PDF and AI research tools: answers float free of the page; quotes and citations can be invented; the papers live in someone else's cloud.
- A folder of PDFs: no search over text, duplicates, no citations, no notes.
**What it costs them:** Hours fixing metadata, citations that do not exist, and agents that cannot be trusted with the literature.
**Emotional tension:** Fear of citing something an AI made up; distrust of anything that silently edits or deletes files.

## Competitive Landscape
Quick market research, 2026-12-20 (sources below).

**Direct: reference managers**
- Zotero: free, open source, local library synced through zotero.org. Zotero 8 brought a unified citation dialog and reader themes, no built-in AI; Zotero 9 added Read Aloud. Agents reach it through community MCP servers (54yyyu/zotero-mcp, Zoteus, hosted ones such as Cotlet and Composio). Falls short: agent access is an add-on, metadata comes from translators and hand edits, nothing checks a quote against its page.
- Mendeley: free tier; AI reading features (Reading Assistant, Ask My Library) behind a paid upgrade. Cloud library.
- ReadCube Papers: the strongest AI-assisted PDF reading of the commercial managers; AI Assistant on a paid plan (about $10 a month). Cloud library.
- Paperpile: strongest for Google Docs and Overleaf; no free plan (from $2.99 a month); connects the library to outside AI assistants.

**Secondary: AI research assistants**
- NotebookLM (now also fronted as Gemini Notebook): grounded in the documents you upload, inline citations within a notebook, no outside search.
- Elicit: claim-level and sentence-level citations, but works from Semantic Scholar's database, not your files.
- SciSpace: highlighted passages and citation help; reviews say summaries still need checking against the source.
- Falls short for all three: the papers live in the vendor's cloud and no review found page-located, code-checked quotes; every review says citations still need checking by hand.

**Indirect:** a folder of PDFs plus grep, or Obsidian with PDF plugins.

**Where paperbank is alone:** an agent-native library (CLI + MCP built in, not an add-on), agents working inside the reader's note threads, quotes located on the page by code, records only from the DOI registry, and a library on your own server read from a laptop.

**Sources:**
- https://www.zotero.org/blog/zotero-8/
- https://alternativeto.net/news/2026/1/zotero-8-brings-unified-citation-dialog-improved-reading-note-tabs-and-linux-arm-support
- https://github.com/54yyyu/zotero-mcp
- https://forums.zotero.org/discussion/comment/508669/
- https://paperguide.ai/blog/mendeley-vs-paperpile/ (vendor-written comparison)
- https://paperguide.ai/blog/paperpile-alternatives/ (vendor-written comparison)
- https://www.g2.com/compare/paperpile-vs-readcube
- https://www.toolworthy.ai/blog/best-ai-research-tools
- https://similarlabs.com/blog/best-ai-research-tools-2026
- https://www.jenova.ai/en/resources/which-ai-tool-is-best-for-literature-reviews-with-verifiable-citations

## Differentiation
**Key differentiators:**
- A super smooth app with maximum visual area: the page fills the window under one 40 px row that is also the title bar; zoom and pinch at 15 to 18 ms a frame; a paper opens on a picture of its page at once.
- Agent-native: every action is a CLI verb returning one JSON envelope; every refusal names what was missing and the command that fixes it; the same verbs as MCP tools.
- Agents in the reader: they see what you are reading, highlight sentences, reply in note threads and send "Show me" invitations that scroll you to the place.
- Grounded by construction: citation records come only from the DOI registry; analysis quotes are located on their page by code, and unlocated claims are dropped.
- Stable identity: a paper's id is the sha256 of its PDF; nothing is deleted except a proven duplicate.
- Your machines: a library on an ssh host and one on your laptop in one desktop window, with sync between them.
**How we do it differently:** Files and SQLite on your own disk, a strict JSON interface, and code checks on everything a model writes.
**Why that's better:** You can hand the literature to an agent and still trust every page number, quote and reference.
**Why customers choose us:** It is the only library where the agent is a first-class user and nothing it writes can corrupt the record.

## Objections
| Objection | Response |
|-----------|----------|
| "I already have 2,000 papers in Zotero." | Drop the PDFs in `inbox/`; ingest files them by DOI and deletes only byte-identical or confirmed duplicates. Everything else waits in review. |
| "Not on PyPI, I have to build it." | The desktop app is a download for macOS and Windows; the package installs from a checkout with one pip command. |
| "Will an AI rewrite my metadata?" | No. Records come from the DOI registry only; model output lives in a separate analysis file, verified by code. |

**Anti-persona:** Someone who wants a hosted cloud service with team billing, or who never uses a terminal or an agent and is happy with their current manager.

## Switching Dynamics
**Push:** Agents that cannot use the reference manager; hand-fixed metadata; AI answers without page numbers.
**Pull:** A library the agent can operate fully, a fast reader with margin threads, page-located quotes.
**Habit:** Years of collections, tags and notes in an existing manager.
**Anxiety:** Losing files or notes; a young project.

## Customer Language
**How they describe the problem:**
- No verbatim user quotes collected yet; add them from issues and feedback.
**Words to use:** library, paper, page, citation, note, thread, agent, DOI registry, on your own machine.
**Words to avoid:** "seamless", "revolutionary", "AI-powered" as a label, "smart" without saying what it does.
**Glossary:**
| Term | Meaning |
|------|---------|
| Data root | The folder that holds one library |
| Ingest | Filing PDFs dropped in `inbox/` |
| Review | Where every PDF ingest could not settle waits, never deleted |
| Envelope | The one JSON object every command prints |
| Device | A library the desktop app can show: an ssh host or a folder |

## Brand Values
**1. Every page number is real.** A quote, citation or analysis claim you see can be found on the PDF page it names.
*Costs us:* Analysis items with no located quote are thrown away, even when they look right.

**2. Your library never moves.** A paper is the sha256 of its bytes; editing paperbank never re-keys or moves it.
*Costs us:* No DOI- or title-based folder names; renaming happens in a separate layer.

**3. Nothing is deleted on a guess.** Only a proven duplicate is removed; every doubt goes to review.
*Costs us:* A review queue the user has to clear by hand.

**4. The agent is a full user.** Anything a person can do, an agent can do from a shell with one JSON answer.
*Costs us:* Every feature ships with a CLI verb, a JSON shape and a refusal that names its fix.

**Where each one is enforced:**
1. `src/paperbank/analyse/verify.py`
2. `src/paperbank/store.py`, `CLAUDE.md` rule "Identity is the sha256 of the PDF bytes"
3. `CLAUDE.md` rule "Nothing is deleted except a proven duplicate"; `review/`
4. `src/paperbank/refusal.py`, `src/paperbank/cli/`

## Brand Voice
| Attribute | Means | Doesn't mean | Example line |
|-----------|-------|--------------|--------------|
| Exact | Says what happens, with the number or the command | Jargon for its own sake | "Every refusal names what was missing and the command that fixes it." |
| Confident | States what it guarantees and stands on it | Hype, superlatives | "Nothing a model writes ever enters the citation record." |
| Quiet | Short sentences, no exclamation marks | Dull or apologetic | "Every command prints one JSON object and nothing prompts." |

**Tone by context:**
- README hero: confident, one promise per line, proof right after.
- Reference sections: exact, command first.
- Errors: what was missing, the command that fixes it.
**Terms we own:** data root, envelope, review, Show me.
**Never use (and why):** "seamless" (there are edge cases and we document them), "hallucination-free" (we say what is checked instead).

## Proof Points
**Metrics:** 19 citation styles; one JSON envelope per command; desktop app 0.1.4 for macOS (Apple Silicon) and Windows x64; a working library of 600+ papers on an HPC host.
**Value themes:**
| Theme | Proof |
|-------|-------|
| Grounded | Analysis quotes stored as `{page, start, end}`; unlocated items dropped |
| Agent-native | `paperbank mcp`; `notes reply`; `invite`; `viewing` |
| Smooth, all page | Zoom frames 15 to 18 ms after a pinch lifts (spec/reader/rendering.md); 40 px title row with the window buttons in it (spec/app/desktop.md) |
| Safe | sha256 identity; review queue; trash folder |

## Goals
**Business goal:** Adoption by researchers who work with AI agents; GitHub stars and releases downloaded.
**Conversion action:** Download the desktop app, or `pip install` and `paperbank init`.

## Learnings
| Date | Learning | Evidence | Applies to | Status |
|------|----------|----------|------------|--------|
| 2026-12-20 | README benefit copy speaks in outcomes a developer pictures at once (an agent in your library, quotes you can check); implementation detail (px, GPU, sha256, registry names) stays in Features and the wiki | User: "why paperbank it reads too technical ... needs to be understandable clearly by a tech person" | README, launch copy | active |
| 2026-12-20 | "A super smooth app with max visual area utilization" is a headline selling point | User decision | README hero, Why, features, comparison | active |

## Changelog
- v4 (2026-12-20) — Learning added: benefit copy in plain outcomes, detail kept for Features and the wiki (copywriting skill, at the user's request).
- v3 (2026-12-20) — Competitive Landscape rewritten from quick market research (Zotero and its MCP servers, Mendeley, ReadCube Papers, Paperpile, NotebookLM, Elicit, SciSpace), with sources.
- v2 (2026-12-20) — Added smoothness and maximum page area as a key differentiator and proof theme, at the user's request.
- v1 (2026-12-20) — Initial context, auto-drafted from the repository (README, CLAUDE.md, spec/, pyproject.toml).
