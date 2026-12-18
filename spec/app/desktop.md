# The desktop app: Tauri v2, Cloud and this device, fully agentic

## Demand

- "design it to make it has the potential to be made into a rust app with tauri v2. go install and take refrence of the tauri skill" *(user, 2026-11-28)*
- "the tauri app is like a local one, but also fully agentic" *(user, 2026-11-28)*. Reading: a desktop app an agent can operate as completely as the user can: read and write the library and notes, see what the user is reading, and take the app to a paper, page or note.
- "make it a proper package for easy publish" *(user, 2026-11-28)*: the Python package is what the desktop app starts, so it must install from a wheel with the web app inside.
- "on fornax we have this paperbank. can u make it a tauri v2 app so that I can run on my pc with a fornax key to make it easier? ie I have full feature with fornax paperbank on my pc." *(user, 2026-12-18)*. Confirmed choices: the web app bundled in the app; the system's own ssh (Windows OpenSSH, and the same on macOS); `src-tauri/` in this repository; a portable exe; started by a double click.
- "make it fully agentic as well, just like the paperbank design" *(user, 2026-12-18)*
- "the current top row should be in the same row as the windows minimize, maximize and close button row with the matt glass design" *(user, 2026-12-18)*; "top row text, icon and the minimize, maximize, close button should align horizontally centred"; "the minimize maximize and close button should be the same style (color, stroke width) as other buttons" *(user, 2026-12-18)*
- "make this app local compatible as well, meaning we can have the cloud file as well the local bank with batch importer (works both ways)" *(user, 2026-12-18)*. Confirmed choices: the local bank is served by a pip-installed paperbank; the importer copies whole paper folders with their notes; one bank at a time with a switch in the top row; the local root defaults to `~/Documents/paperbank`.
- "ur cloud or local option is ugly. change to make it as device option, which shows device name (this device or cloud (name))" *(user, 2026-12-18)*
- "put sync and device (cloud) setting to setting panel as well" *(user, 2026-12-18)*: the Settings page's Devices and Sync sections (`app/settings.md`).
- "allow paperbank to have a rather small min window size"; "the launching app size (first size) should be rather small"; "home top row button right side need to be more compacted"; "when I entered setting I cannot go out"; "remove the 'copy these paper to this laptop'" *(user, 2026-12-18)*

## Behaviour

**Two banks, one window.** A bank is one paperbank library and its `paperbank serve`:

| bank | shown as | served by | reached at |
|---|---|---|---|
| Cloud | "Cloud (fornax)", after the ssh host | `paperbank serve --ensure` on the host, started or found over ssh | an ssh `-L` forward to a loopback port here |
| Local | "This device" | `paperbank serve --port N` from the pip-installed paperbank, with the app's own `local-config.json` (root `~/Documents/paperbank`, made with `paperbank init` the first time) | that loopback port |

Each bank's loopback port is chosen once when the app starts and never changes while it runs, so the page's server address stays valid when a forward drops and is made again (sleep, network change, VPN) or the local server is restarted.

**Settings file.** `connection.json` in the app's config folder (Windows `%APPDATA%/org.paperbank.desktop/`, macOS `~/Library/Application Support/org.paperbank.desktop/`): `{"cloud": {"host", "user", "key", "serve"?, "ssh"?}, "local": {"root"?, "paperbank"?}}`. A missing file is written as a template. Every failure names this file and what to fill in.

**ssh.** The system's own `ssh` with `-F none` (nothing from `~/.ssh/config`, so that host's own forwards never collide), the given key, `IdentitiesOnly`, `BatchMode` (never waits for a password or a question) and host keys checked against `~/.ssh/known_hosts` as usual. First `ssh host "bash -lc 'paperbank serve --ensure'"` and the port read from its envelope (as `paperbank connect`), then `ssh -N -o ExitOnForwardFailure=yes -L <local>:127.0.0.1:<port>`. On Windows no console window shows; quitting stops the forward and the local server with everything they started.

**Starting.** A double click opens the window at once. Until the chosen bank answers, the page shows "Connecting to Cloud (fornax)" with a spinner; on a failure, the reason, Retry, and "Open This device instead" (`web/src/ui/BankGate.tsx`). The Library shows as soon as the bank answers.

**The device picker** (`web/src/ui/DevicePicker.tsx`) stands in the top row of the Library, Topics, Notes and Settings: the icon and name of the device whose library the window shows, and a chevron. Its menu lists both devices, each with a dot and a word for how it stands (connected, connecting, not connected) and its place (`user@host`, or the local root); the shown one is ticked. Choosing the other reloads the page on its server at the Library and is remembered for the next start.

**Copy between devices: the batch importer, both ways.** A library row offers "Copy to this device" when the window shows the Cloud, and "Copy to Cloud (fornax)" when it shows this device. (The batch line under the search field, "Copy these N papers to ...", was removed at the user's request; `copyPapers` in `web/src/library/copy.ts` still copies any list.) Rows of four papers go as one bundle (`GET /api/bundle?ids=` here, `POST /api/bundle` there); a grey fill shows how far it has gone; a toast says how many were added, already there, and how many notes merged. A bundle (`src/paperbank/transfer.py`) holds each paper's whole library folder (PDF, record, page text, analysis, tags), its notes, replies, titles, pins and reading position, the pictures of area notes and the files attached to comments. The receiving library files a paper only when its PDF hashes to its id, never touches a paper it holds already, and merges notes and replies by id, so copying twice changes nothing. Nothing is ingested or analysed again. The same as commands: `paperbank export <id>... --out bundle.tar`, `paperbank import bundle.tar`.

**The window** opens at 920 x 620 and can be made as small as 400 x 320: the Library's row then shows the device picker as its icon alone and the reader's tools scroll sideways.

**The title row.** Windows: the window has no frame. At its right end, together: the device picker, the theme, Settings, then the window buttons. Settings shows a back arrow first (and Escape) to return to the page it was opened from. The page's own top row is the title row: the Library's 56 px sticky bar, the reader's 40 px matte bar. The minimise, maximise (restore) and close buttons stand at its right end, drawn as every other icon button (32 px, muted ink, 1.6 stroke, the same hover), on the row's centre line (`web/src/ui/WindowControls.tsx`). Settings stands right beside minimise. Empty parts of the row drag the window and a double click there maximises it (`data-tauri-drag-region`). macOS: the title bar is laid over the page (`TitleBarStyle::Overlay`), so the traffic lights stand at the row's left end and the row keeps 76 px clear for them. The space the buttons take is `--pb-caption-right` / `--pb-caption-left` (`web/src/ui/desktop.ts`).

**Links.** The reader's own pages stay in the window; a link to a reader page opened in a new window (`target=_blank`) opens in place; a print preview (`blob:`) opens its own window; every other address opens in the system browser. HTML5 drag and drop is the page's (Tauri's own handler is off), so dropping PDFs on the Library works as in a browser.

**Fully agentic.** Everything the user can do in the app is a route an agent can call and a CLI verb an agent can run, on the host of the bank shown, and every write is an event both see at once.

| agent wants to | how |
|---|---|
| read and search the library, papers, pages | `paperbank search`, `show`, `read` (CLI); `GET /api/library`, `/api/paper/<id>` |
| read, write, answer, follow notes | `paperbank notes search/show/reply/watch/export`; the app shows agent replies live through `/api/events` |
| see what the user is reading | `paperbank viewing` (`reader/agent-attention.md`) |
| show the user a place | `paperbank invite <id> ['sentence']` |
| take the app somewhere | `paperbank open <id> [--page N] [--note ID]`: when a desktop app follows the server's event stream (`/api/events?client=desktop`, counted as `apps` in `/api/ping`), it is `POST /api/navigate`, a "navigate" event the app follows and comes to the front; with no app connected it opens the browser as before |
| open the app at a place from outside | the deep link `paperbank://read/<id>?page=N&note=ID` (registered at start on Windows and Linux; on macOS from the bundle); a second start hands its link to the running app |
| move papers between libraries | `paperbank export` / `paperbank import`; `GET` / `POST /api/bundle` |
| use it all as tools | `paperbank mcp`: an MCP server on stdin/stdout (JSON-RPC 2.0) with typed tools for search, filter, show, read, cite, refs, open, viewing, invite and notes, and `paperbank` for any other verb. Each tool runs the CLI and answers its envelope. From another machine: `ssh <host> paperbank mcp` |

**Seams.** Every server address in the web app goes through `server()` in `web/src/api.ts`. The shell sets `window.__PAPERBANK_BANKS__`, `__PAPERBANK_BANK__` and `__PAPERBANK_SERVER__` in an initialization script before the page loads. The server answers the desktop origins (`tauri://localhost`, `http(s)://tauri.localhost`) with CORS headers, exposes `Content-Range`, `Accept-Ranges` and `Content-Length` to them so pdf.js reads PDFs in ranges, and binds 127.0.0.1 only. Tauri commands are for the shell alone: `bank_states`, `bank_retry`, `connection_get` and `connection_set` (connection.json, from Settings), and the window's own (minimise, maximise, close, drag, focus). Data never goes through `invoke`.

**Windows.** paperbank runs a library on Windows as on Linux and macOS: `src/paperbank/portable.py` holds what differs (file locks, detached children and stopping them, by-name links as hard links where symlinks are not allowed, process priority).

## Never

- Data passed through Tauri `invoke` commands (it would fork the app into a browser build and a desktop build).
- A server listening beyond 127.0.0.1, or answering CORS for any origin but the desktop webview's.
- A UI action with no route and no CLI verb behind it.
- Absolute server addresses stored inside notes.
- Reading `~/.ssh/config` for the app's ssh: its forwards for the same host (the user's own sessions) collide with the app's.
- A blocking dialog before the window: the window opens at once and says how the bank stands.
- An import that overwrites or deletes anything in the receiving library, or files a PDF that does not hash to its id.
- A Cloud / Local pill switch (*superseded* by the device picker).

## Status

- Built and run on Windows 11 (2026-12-18): the portable `src-tauri/target/release/paperbank.exe` connects to fornax and shows its library; Local serves `~/Documents/paperbank`.
- The fornax server runs the older reader (version 3) until this code is installed there and its serve restarted; until then `paperbank open` cannot move the app.
- macOS: written (overlay title bar, the same ssh), not built or run; it needs a Mac to build.
- Analysis of papers dropped on this device needs `pi` on this device; without it they are filed and left unanalysed.
- Not built: the frozen sidecar (the local bank needs a pip-installed paperbank).

## Where it lives

- `src-tauri/`: `lib.rs` (the banks, commands, deep link, quitting), `banks.rs`, `connection.rs` (connection.json), `tunnel.rs` and `ssh.rs` (Cloud), `local.rs` (Local), `process.rs`, `window.rs` (the window, initialization script, links), `links.rs`; `tauri.conf.json`, `capabilities/default.json`.
- `web/src/ui/`: `banks.ts`, `BankGate.tsx`, `DevicePicker.tsx`, `WindowControls.tsx`, `desktop.ts`, `Navigator.tsx`; `web/src/library/`: `copy.ts`, `CopyButton.tsx`, `CopyShown.tsx`; `web/src/api.ts` (`server`, `DESKTOP`, the event stream's `client=desktop`).
- `src/paperbank/`: `serve.py` (`APP_ORIGINS`, `cors`, `/api/ping` `apps`, `/api/bundle`), `notes/routes.py` (`events`, `apps`, `/api/navigate`, `/api/bundle`), `notes/attention.py` (`app_path`, `navigate`), `transfer.py`, `cli/bundles.py`, `cli/mcp.py`, `cli/library.py` (`cmd_open`), `portable.py`.

## Checks

- `tests/test_desktop.py`: navigation reaches a desktop app and is refused for a bad page; the desktop origin reads byte ranges; `paperbank mcp` lists and runs tools; a bundle moves a paper whole and twice changes nothing; a bundle whose PDF is not its id is refused; a new library answers before its first ingest.
- `tests/test_notes.py::test_desktop_origin_may_read`, `tests/test_cli.py::test_web_app_is_built_into_the_package`.
- `cd src-tauri && cargo test`: a deep link becomes the reader's address; only the app's origin stays in the window; serve's port is read past login output.
- 2026-12-18 by hand on Windows 11: the exe opened, connected to fornax over ssh with the key in connection.json and showed its 621 papers.
