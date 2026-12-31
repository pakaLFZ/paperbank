# Feature specifications

Each file records a feature as the user described it. Code follows the spec. When a description changes, the new demand is first restated to the user and confirmed, then this folder is updated, and only then is the code changed. A file holds at most 500 lines and covers one topic.

Every file has the same parts:

- **Demand**: what the user asked for. A line marked *(user, date)* is the user's own description, quoted where the words matter. A line marked *(from code)* was written down from what paperbank does and has not yet been confirmed by the user. Where the two disagree, the user's line decides.
- **Behaviour**: what a person or an agent sees, stated so that it can be checked.
- **Never**: the designs that were tried or proposed and rejected, so they are not built again.
- **Status**: where the code does not yet meet the demand.
- **Where it lives** and **Checks**: the code and the tests that hold it.

The standing rules of the repository (identity is the PDF's sha256, the PDF is never modified, every refusal names its fix) are in `CLAUDE.md`; the reader's visual brief is `web/PRODUCT.md`.

| Folder | File | Topic |
|--------|------|-------|
| `reader/` | `panels.md` | The contents and notes panels float over the page; the corner buttons stand still and the open notes panel takes them in, as cavitas's panel does; the tools are in the top-right row, the other buttons in a three-dot menu |
| | `marks-and-comments.md` | Marks (highlight, underline, pen, words on the page) stay on the page; areas and commented passages are notes; the comment box opens at once, Enter sends, sending is optimistic; marks can be hidden; words on the page resize by Ctrl+] / Ctrl+[ and move and reshape by dragging |
| | `rendering.md` | Smooth scroll and zoom; page pictures, a paper opening on its picture, zoom as a picture; one page or two pages side by side |
| | `benchmark.md` | The zoom benchmark built into the reader, for developers only: `?bench=zoom`, `window.paperbank.bench()` or `pnpm bench`; nothing in the menus; every result carries the settings in force |
| | `page-numbers-and-scrollbar.md` | Big faint page numbers float left of each page, rest just above the window's foot, move with a zoom in real time and fade out where there is no room; one capsule scrollbar is drawn just right of the pages, no horizontal one |
| | `links.md` | Links in the paper take no click; right click opens a menu with Open link and Copy link |
| | `citations.md` | Pointing at a citation shows its reference as a card: a paper in the library opens in a new window, any other shows its citation and DOI |
| | `agent-highlights.md` | `paperbank notes highlight`: an agent highlights a paper's key sentences, found by their words in the PDF |
| | `agent-attention.md` | `paperbank viewing`: what the reader has open and selected; `paperbank invite`: a notification that, on Show me, scrolls the reader to a sentence and lights it up for a moment |
| `comments/` | `mentions.md` | `@` in a comment searches the library and links a paper |
| | `attachments.md` | Files attached to a comment, images previewed |
| `library/` | `layout.md` | The Library and Notes pages share one column and one search-field width |
| | `paper-actions.md` | Cite in the reader's top row; delete, rename and cite on a library row, shown when it is pointed at |
| | `topics-and-pins.md` | The Topics page: folders made by hand or by an agent, then the rest sorted by topic, shown as a map, an outline or folders; pinned papers lead the Library |
| | `links-map.md` | The Links view of Topics: papers that cite each other, found by the registry's lists and in their text, as a living graph with clusters and options; links and places made by hand or by an agent; the cited works the library lacks |
| | `search.md` | The Library search field matches the last word typed as a word's start, so "Bench" finds "Benchmarks" |
| | `arxiv-filing.md` | An arXiv preprint files under its DataCite DOI (10.48550/arxiv.<id>), its id read from the margin stamp or the file name, after the title check |
| | `requests.md` | `paperbank request watch`: an agent that asked for papers is told as each one is filed, before its analysis, and when the batch is filled |
| | `drop-to-add.md` | PDFs and folders dropped on the Library are uploaded as rows with a grey progress fill, ingested, filed without a DOI when none is found, and analysed |
| `app/` | `browser-open.md` | `paperbank`, `paperbank open` and `request open` open pages in the user's browser: through `folio opener` at once in a plain ssh terminal, through VS Code in a VS Code terminal |
| | `desktop.md` | The Tauri v2 desktop app: Cloud (a library on an ssh host, forwarded over ssh) and This device (a local library), a device picker and copy both ways, the title row with the window buttons, agents moving the app (`paperbank open`, deep link, `paperbank mcp`) |
| | `skill.md` | `paperbank skill`: the command itself teaches an agent, by topics, with no skill file |
| | `settings.md` | The gear beside the theme button opens Settings; the citation format (19 styles, each shown on a real paper) used by the Cite menu, which opens already filled |
| | `settings-registry.md` | Every tuning number and every key the web app keeps, in one file (`web/src/settings/registry.ts`); `window.paperbank.settings()` shows what is in force |
