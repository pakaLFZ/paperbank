<p align="center"><img src="docs/images/icon.png" width="96" alt="The paperbank icon"></p>

# paperbank

The paper library you and your AI agent share.

![The paperbank reader: a sentence highlighted in a paper, and beside it a note where the reader asks a question and the agent answers from the table on the same page](docs/images/app.png)

<sub>The paper shown: Son et al., [When to Hand Off, When to Work Together](https://arxiv.org/abs/2603.02050), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).</sub>

A new paperbank opens empty, and this is where you start:

![An empty paperbank library with its search field and Add paper](docs/images/empty.png)

<a id="install-on-a-mac"></a>

## Install

| Your computer | Do this |
|---|---|
| Mac (Apple silicon) | Open `paperbank_<version>_aarch64.dmg` from the [latest release](https://github.com/pakaLFZ/paperbank/releases/latest) and drag paperbank to Applications. It is signed and checked by Apple. |
| Windows 10 and 11 (x64) | Save `paperbank-<version>-windows-portable.exe` anywhere and open it: portable, nothing to install. It is not signed, so Windows may warn at first: choose More info, then Run anyway. The first launch fetches its Python part and needs the internet once. A `paperbank://` link opens the copy of paperbank that was started last. |
| A server, or the command line | The Python package, from a checkout: [Install and configure](https://github.com/pakaLFZ/paperbank/wiki/Install-and-Configure). |

The first launch sets up what it needs in about 20 seconds, with the internet on. For a library on a server, click the server in Settings, Devices: the hosts of your ssh settings are listed there, and paperbank sets itself up on the one you choose.

## Use it with your agent

1. Give your agent the command. On a Mac with the app, once:

   ```bash
   mkdir -p ~/.local/bin && cat > ~/.local/bin/paperbank <<'END' && chmod +x ~/.local/bin/paperbank
   #!/bin/sh
   app="$HOME/Library/Application Support/org.paperbank.desktop"
   export PAPERBANK_CONFIG="${PAPERBANK_CONFIG:-$app/local-config.json}"
   exec "$app/runtime/env/bin/paperbank" "$@"
   END
   ```

   Then tell your agent: use paperbank, run `paperbank skill` first. The guide comes with the command, so there is no skill to install; or let it use `paperbank mcp`.
2. Highlight a sentence or mark an area on the page, and write what you want to know. Copy, beside it, gives your agent the place: paper, page and note.
3. The agent answers in the same note, with the page it read. *Show me* takes you there.

## What it does

| | |
|---|---|
| Files your PDFs | Drop them in. Each is matched to its DOI and checked against its own text; copies are not kept twice. |
| Finds | Titles, authors and the full text at once, with the page of every hit. |
| Reads smoothly | The page gets the window; tools share one thin row. Point at `[14]` or "Fig. 3" to see it. |
| Keeps your notes | Highlights, drawings and threads live beside the PDF, never inside it. |
| Cites | 19 styles, from the DOI registry and never from the agent. |
| Shows how papers connect | Topic folders, and a living map of which papers cite each other. |
| Moves in | A Zotero library, or Mendeley through Zotero, with its marks on the same spots. |

Everything, with pictures and a comparison with other tools: [paperbank in detail](docs/features.md).

## Your files

The library is a plain folder, `~/Documents/paperbank` unless you choose another. Every quote the agent gives is first found on its page; one that cannot be found is refused. Every citation comes from the paper's DOI record.

## Documentation

The full manual is in the [wiki](https://github.com/pakaLFZ/paperbank/wiki):

| Page | What it covers |
|---|---|
| [Desktop app](https://github.com/pakaLFZ/paperbank/wiki/Desktop-App) | Devices, copying and syncing papers, building the app |
| [Install and configure](https://github.com/pakaLFZ/paperbank/wiki/Install-and-Configure) | The Python package and its config |
| [For AI agents](https://github.com/pakaLFZ/paperbank/wiki/For-AI-Agents) | Shell commands, MCP, [AGENTS.md](AGENTS.md) and [the skill](skills/paperbank/SKILL.md), the text of `paperbank skill` as a file |
| [Ingest](https://github.com/pakaLFZ/paperbank/wiki/Ingest) and [Data root](https://github.com/pakaLFZ/paperbank/wiki/Data-Root) | How PDFs are filed, and where everything lives |
| [Commands](https://github.com/pakaLFZ/paperbank/wiki/Commands) | Every command and its JSON answer |
| [Reader](https://github.com/pakaLFZ/paperbank/wiki/Reader) | Marks, comments, keys and Settings |
| [More](https://github.com/pakaLFZ/paperbank/wiki) | OpenAlex, remote opening, analysis, architecture, publishing |

Every behaviour is written down in [spec/](spec/README.md), and the code follows it.

## Build from source

On a Mac you need Xcode's command line tools (`xcode-select --install`), [Rust](https://rustup.rs), and [Node.js](https://nodejs.org) 20 or later with [pnpm](https://pnpm.io/installation):

```sh
git clone https://github.com/pakaLFZ/paperbank && cd paperbank/web
pnpm install --frozen-lockfile
pnpm desktop:bundle    # the app and its disk image, in src-tauri/target/release/bundle/
```

A copy you build runs on your own Mac at once; on another Mac macOS asks first.

The command line alone:

```bash
git clone https://github.com/pakaLFZ/paperbank && cd paperbank
python3 -m venv .venv && .venv/bin/pip install -e '.[docling,pymupdf,cite]'
.venv/bin/paperbank init --root ~/papers --mailto you@example.org

cp ~/Downloads/*.pdf ~/papers/inbox/
.venv/bin/paperbank ingest                       # file them by DOI
.venv/bin/paperbank search 'dispersion correction'
.venv/bin/paperbank                              # open the reader in your browser
```

## Licence

MIT. The optional PyMuPDF engine (`[pymupdf]`) is AGPL-3.0. Installing it is your choice, and
paperbank runs without it. Docling (`[docling]`) is MIT. The citation styles in `src/paperbank/styles/` are the CSL project's
(zotero.org/styles), CC BY-SA 3.0, unchanged; each file names its authors.

Part of [adnotae](https://fuzhili.me/adnotae/), apps you share with your agent: [canvae](https://github.com/pakaLFZ/canvae) (spread out your data), [folio](https://github.com/pakaLFZ/folio) (make slides) and [narro](https://github.com/pakaLFZ/narro) (make videos).
