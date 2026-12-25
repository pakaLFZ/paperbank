# The desktop app: Tauri v2, Cloud and this device, fully agentic

## Demand

- "design it to make it has the potential to be made into a rust app with tauri v2. go install and take refrence of the tauri skill" *(user, 2026-11-28)*
- "the tauri app is like a local one, but also fully agentic" *(user, 2026-11-28)*. Reading: a desktop app an agent can operate as completely as the user can: read and write the library and notes, see what the user is reading, and take the app to a paper, page or note.
- "make it a proper package for easy publish" *(user, 2026-11-28)*: the Python package is what the desktop app starts, so it must install from a wheel with the web app inside.
- "on fornax we have this paperbank. can u make it a tauri v2 app so that I can run on my pc with a fornax key to make it easier? ie I have full feature with fornax paperbank on my pc." *(user, 2026-12-18)*. Confirmed choices: the web app bundled in the app; the system's own ssh (Windows OpenSSH, and the same on macOS); `src-tauri/` in this repository; a portable exe; started by a double click.
- "make it fully agentic as well, just like the paperbank design" *(user, 2026-12-18)*
- "also the minimize, maximize and close button should be of the same windows style, the rest of the buttons horizonally center aligns with them" *(user, 2026-12-19)*: this replaces drawing them as the app's own icon buttons.
- "the current top row should be in the same row as the windows minimize, maximize and close button row with the matt glass design" *(user, 2026-12-18)*; "top row text, icon and the minimize, maximize, close button should align horizontally centred"; "the minimize maximize and close button should be the same style (color, stroke width) as other buttons" *(user, 2026-12-18)*
- "make this app local compatible as well, meaning we can have the cloud file as well the local bank with batch importer (works both ways)" *(user, 2026-12-18)*. Confirmed choices: the local bank is served by a pip-installed paperbank; the importer copies whole paper folders with their notes; one bank at a time with a switch in the top row; the local root defaults to `~/Documents/paperbank`.
- "ur cloud or local option is ugly. change to make it as device option, which shows device name (this device or cloud (name))" *(user, 2026-12-18)*
- "put sync and device (cloud) setting to setting panel as well" *(user, 2026-12-18)*: the Settings page's Devices and Sync sections (`app/settings.md`).
- "if cloud verification failed there should be a complete gui guide to edit setting and config cloud instead of just provide the option to switch device" *(user, 2026-12-19, after the Mac app stopped at "Host key verification failed" with only Retry and "Open This device instead", and the fix was editing connection.json and known_hosts by hand)*
- "also, e.g. when paperbank connect server failed, there should be a button option to try again"; then "the reconnect should be on the device list popover whenever its showing red" *(user, 2026-12-19, after the VPN dropped while the app was open: the Cloud gave up after two tries and no control connected it again)*
- "the traffic light is not horizontally aligned to other buttons"; "looking from the left, the red circle should be on the center of the rounded corner, which currently its not"; "make the top row title not seletable so that drag the window becomes aesier" *(user, 2026-12-19)*
- "in mac, file option add new window as well pls" *(user, 2026-12-19)*: macOS's menu bar has File > New Window (Cmd+N).
- "allow paperbank to have a rather small min window size"; "the launching app size (first size) should be rather small"; "home top row button right side need to be more compacted"; "when I entered setting I cannot go out"; "remove the 'copy these paper to this laptop'" *(user, 2026-12-18)*
- "also design the app so that the app can have multiple window (multiple instance running at once)" *(user, 2026-12-18)*
- "put sync into device, and device should first be device management assume user have more than 1 device" *(user, 2026-12-19)*; asked whether to support any number of devices or only lay the page out for them, the user chose any number.

- "This library's server is older than Zotero import and export. Update paperbank on it (pip install from this release) and restart paperbank serve, or choose This device. this is stupid, it should update automaticallty" *(user, 2026-12-20)*

- "make sure when someone used dmg only they will have relevant package installed for features of paperbank"; "make such option default installed during first launch" *(user, 2026-12-20)*

- "make a new copy then so that open on device is the default optino and cloud is the extra" *(user, 2026-12-20)*

- "the app opened, but white screen"; "before u release, go search other possible reason why it went white. ask fable for advice as well. do research as well" *(user, 2026-12-20)*

## Behaviour

**Any number of devices.** connection.json (the app's config folder) holds `{"devices": [...]}`, each `{"id", "name", "kind": "ssh", "host", "user", "key", "serve", "ssh"}` or `{"id", "name", "kind": "local", "root", "paperbank"}`; a file in the older form `{"cloud": {...}, "local": {...}}` is read as the two devices "cloud" and "local", so the chosen device and each device's saved place carry over. Each device has its own bank on a loopback port fixed for the app's life (`src-tauri/src/banks.rs`, `lib.rs` `sync_devices`): an ssh forward or a local `paperbank serve`; a local device other than "local" keeps its server's files in `devices/<id>/` of the config folder. The device picker, Copy (a menu of the other devices when there are several), the failure screen's "Open … instead" and Sync all take the list as it is. A window asks the app for the list as it loads (`web/src/ui/bootBanks.ts`), so after a device is added or removed a reload shows it. Managed in Settings, Devices (`spec/app/settings.md`).

**Many windows, one app.** Any number of reader windows can be open at once, all in one app process, so they share its two banks: one ssh tunnel to the Cloud and one local server, never one per window. Starting paperbank again (the exe, a shortcut) opens another window; so do Ctrl+N (Cmd+N) on any page (the Library) and "Open in new window" in the reader's three-dot menu (the paper as it is shown); a middle click on a paper, or any link the page opens in a new window, opens that page in its own window. The first window is `main` and stands in the middle of the screen; the others are `reader-1`, `reader-2`, ... where the system puts a new window. Closing a window closes only it; closing the last ends the app and its banks. A deep link (paperbank://...) and an agent's `paperbank open` go to the window used last (the one that last had focus), and only that window follows; the others stay where they are. The device chosen in one window is the one a newly opened window starts on (`localStorage`). (*superseded*: one window; a second start brought it to the front.)

**Two banks, one window.** A bank is one paperbank library and its `paperbank serve`:

| bank | shown as | served by | reached at |
|---|---|---|---|
| Cloud | "Cloud (fornax)", after the ssh host (an address such as 172.20.6.26 is shown whole) | `paperbank serve --ensure` on the host, started or found over ssh | an ssh `-L` forward to a loopback port here |
| Local | "This device" | `paperbank serve --port N` from the pip-installed paperbank, with the app's own `local-config.json` (root `~/Documents/paperbank`, made with `paperbank init` the first time) | that loopback port |

Each bank's loopback port is chosen once when the app starts and never changes while it runs, so the page's server address stays valid when a forward drops and is made again (sleep, network change, VPN) or the local server is restarted.

**Never a white window; runs on older Macs.** The window is the Mac's own WebKit, as old as the Mac's Safari, and pdf.js 6's modern build needs Safari 18.4 to load and Safari 26.2 to open a paper: on a friend's Mac the window stayed white. The web app now uses pdf.js's legacy build (`web/vite.config.ts` points every `pdfjs-dist` import at it), builds for Safari 16.4 (`build.target`), and loads `web/src/polyfills.ts` first in the page and in pdf.js's worker (`web/src/reader/pdfWorker.ts`, which gets nothing from the page): core-js for the language and URL, and AbortSignal.any and reading a ReadableStream with `for await`, which core-js does not cover. Until the app has drawn itself, `index.html` shows "Starting paperbank…", and any error, or a start that takes over 20 s, replaces it with what failed and the Safari version of the web engine (a React error boundary in `web/src/main.tsx` does the same for a render that throws). Checked in Playwright's WebKit 16.4 and 17.0 builds: the Library, Settings and a paper (its pages drawn, its words selectable, marks shown) all work; before, every page was white with "Can't find variable: Iterator". On Safari 16.4 pdf.js's linking of web addresses printed in a paper's text is skipped (its pattern needs Safari 17).

**A new app starts on this computer.** With no connection.json the app writes one device, This device (`local`, a library in `~/Documents/paperbank` run by the app's own paperbank), and opens on it; an ssh host is an extra, added in Settings, Devices, Add device. A connection.json already there is read as it is.

**The app brings its own paperbank.** A folder on this computer whose paperbank program is left at the default, `paperbank`, runs the app's own: on the first launch (every device's library starts with the app) the app fetches `uv`, Astral's Python installer, into its config folder (`runtime/uv`), makes a Python 3.12 environment there (`runtime/env`, Python itself in `runtime/python`) and installs `paperbank[pymupdf,cite]` from the GitHub source of the app's own version (`v<version>`; `main` when that tag does not exist yet), so someone who installed only the app has every feature: the text engine, page pictures, figures, agent highlights, Zotero import and export, and citations in 19 styles. It takes about 20 seconds and about 360 MB, and needs the internet once; the device reads "setting up paperbank" and the window says which step it is on. When the app's version changes, its paperbank is brought to the same version at the next launch. Nothing outside the app's folder is touched: no system Python, no git, nothing on PATH; no download cache is kept. A device that names another program (a full path) runs that one, as before. Docling, the heavier text engine, is not installed; the app's library uses PyMuPDF (`src-tauri/src/install.rs`).

**A host's paperbank updates itself.** The reader on a host says which version of the pages it serves (`READER_VERSION` in `src/paperbank/serve.py`, in `GET /api/ping`); the app knows the version its pages need (`READER_NEEDED` in `src-tauri/src/tunnel.rs`, kept equal by a test; both are raised with every request the web app gains, which a test holds to a list, since 0.1.8 gained the Links map without it and the app left an older host as it was). When the host's is older, the app updates it once per run, before the window shows the library: the device reads "updating paperbank" and the window "Updating paperbank on <device>"; the app pipes paperbank's self-update script (`src/paperbank/selfupdate.py`, carried in the app) over ssh to the Python that runs the host's paperbank, found from the first line of the program the start command names, so a paperbank too old to know the script is updated by it too. The script brings the install to GitHub's main: a git checkout installed with `pip install <dir>` is fast-forwarded and installed again (a checkout with commits GitHub lacks is refused, never reset), an editable install is left alone (a developer's), anything else is `pip install --upgrade git+https://github.com/pakaLFZ/paperbank.git`; then the user's running readers are stopped, waited for, and one is started again. The app then connects to the new reader. When the update is refused or fails, the app connects to the reader as it is and the words go to the app's log; `paperbank update --restart` does the same by hand, and a page whose request the reader does not know says so and gives that command. A folder on this computer that runs the app's own paperbank follows the app's version (above); one that names another program is not updated by the app.

**Settings file.** `connection.json` in the app's config folder (Windows `%APPDATA%/org.paperbank.desktop/`, macOS `~/Library/Application Support/org.paperbank.desktop/`): `{"cloud": {"host", "user", "key", "serve"?, "ssh"?}, "local": {"root"?, "paperbank"?}}`. A missing file is written as a template. Every failure names this file and what to fill in.

**ssh.** The system's own `ssh` with `-F none` (nothing from `~/.ssh/config`, so that host's own forwards never collide), the given key, `IdentitiesOnly`, `BatchMode` (never waits for a password or a question) and host keys checked against `~/.ssh/known_hosts` as usual. First `ssh host "bash -lc 'paperbank serve --ensure'"` and the port read from its envelope (as `paperbank connect`), then `ssh -N -o ExitOnForwardFailure=yes -L <local>:127.0.0.1:<port>`. On Windows no console window shows; quitting stops the forward and the local server with everything they started.

**Starting.** A double click opens the window at once. Until the chosen bank answers, the page shows "Connecting to Cloud (fornax)" with a spinner. The Library shows as soon as the bank answers.

**A failed connection is fixed in the window** (`web/src/ui/BankGate.tsx`, `web/src/ui/SetupGuide.tsx`). The page shows the reason, then a guide: the steps that bank needs, in order, every one editable in place, with the step the error points at marked "This step failed" and a line on what to do there. Nothing needs a text editor or a terminal.

| step (Cloud) | what it holds | marked failed when the error says |
|---|---|---|
| 1 Network | the host must be reachable from here (VPN for an internal host) | `Could not resolve hostname`, `timed out`, `No route`, `Network is unreachable`, `Connection refused` |
| 2 Host and user | Host and User fields | host or user empty |
| 3 Key | the private key file, typed or chosen with Choose… (the system's picker); its public half must be in the host's `~/.ssh/authorized_keys` | `No key file`, `Permission denied` |
| 4 Host key | whether `~/.ssh/known_hosts` knows the host. "Fetch host key" runs `ssh-keyscan` and shows each key's type and SHA256 fingerprint; "Trust this host" adds exactly those lines to `~/.ssh/known_hosts`. A changed host key (`REMOTE HOST IDENTIFICATION HAS CHANGED`) is never trusted from here: the step says so and names the line to remove | `Host key verification failed`, `No ... host key is known`, `HOST IDENTIFICATION HAS CHANGED` |
| 5 paperbank on the host | the start command (`paperbank serve --ensure`), run through `bash -lc`; paperbank must be on the login shell's PATH | `command not found`, or any other failure |
| Advanced | the ssh program (empty: `ssh` from PATH) | `cannot run ssh` |

| step (This device) | what it holds | marked failed when the error says |
|---|---|---|
| 1 paperbank program | typed or chosen; a Finder-started app has no shell PATH, so a full path such as `~/.local/bin/paperbank` | `cannot run` |
| 2 Library folder | typed or chosen; made with `paperbank init` the first time | any other failure |

"Try again" connects that bank again as it is set, changing nothing. "Save and connect" writes `connection.json` and connects that bank again (whether or not a value changed); its state shows in place, and the Library opens once it answers. "Open This device instead" (or Cloud) stays as the last button.

**The device picker** (`web/src/ui/DevicePicker.tsx`) stands in the top row of the Library, Topics, Notes and Settings: the icon and name of the device whose library the window shows, and a chevron. Its menu lists both devices, each with a dot and a word for how it stands (connected, connecting, not connected) and its place (`user@host`, or the local root); the shown one is ticked. Choosing the other reloads the page on its server at the Library and is remembered for the next start. **A device whose dot is red (not connected) carries a Reconnect button on its row**: it asks the shell for another try (`bank_retry`), the menu stays open, and the row reads connecting and then connected or not connected again; while a device is connecting the menu asks how it stands every 0.7 s instead of every 5 s. The Cloud turns red when its ssh forward has dropped and two tries to make it again have failed (a VPN that went away); nothing but Reconnect, the failure screen or a restart then tries again. When the device the window shows is connected again, the Library and Topics load again if they were showing a failure.

**Copy between devices: the batch importer, both ways.** A library row offers "Copy to this device" when the window shows the Cloud, and "Copy to Cloud (fornax)" when it shows this device. (The batch line under the search field, "Copy these N papers to ...", was removed at the user's request; `copyPapers` in `web/src/library/copy.ts` still copies any list.) Rows of four papers go as one bundle (`GET /api/bundle?ids=` here, `POST /api/bundle` there); a grey fill shows how far it has gone; a toast says how many were added, already there, and how many notes merged. A bundle (`src/paperbank/transfer.py`) holds each paper's whole library folder (PDF, record, page text, analysis, tags), its notes, replies, titles, pins and reading position, the pictures of area notes and the files attached to comments. The receiving library files a paper only when its PDF hashes to its id, never touches a paper it holds already, and merges notes and replies by id, so copying twice changes nothing. Nothing is ingested or analysed again. The same as commands: `paperbank export <id>... --out bundle.tar`, `paperbank import bundle.tar`.

**The window** opens at 920 x 620 and can be made as small as 400 x 320: the Library's row then shows the device picker as its icon alone and the reader's tools scroll sideways.

**The title row.** Windows: the window has no frame. At its right end, together: the device picker, the theme, Settings, then the window buttons. Settings shows a back arrow first (and Escape) to return to the page it was opened from. The page's own top row is the title row: 40 px of matte glass on every page (`library/layout.md`). The minimise, maximise (restore) and close buttons stand at its right end, drawn as Windows 11 draws its own: each 46 px wide and the row's full 40 px high, flush with the window's top and right edges, the system's glyphs (Segoe Fluent Icons, Segoe MDL2 Assets on Windows 10) at 10 px in ink, a faint fill under the pointer (6 % ink) and close red (#c42b1c) with a white cross (`web/src/ui/WindowControls.tsx`, `.pb-caption` in `web/src/styles.css`). Every other button of the row stands on the same centre line, 20 px from the top: the reader's row is the full 40 px with its buttons centred in it. Settings stands right beside minimise. Empty parts of the row and the reader's paper name drag the window and a double click there maximises it (`data-tauri-drag-region`); no text in the row can be selected, so a press there always drags. macOS: the title bar is laid over the page (`TitleBarStyle::Overlay`), so the traffic lights stand at the row's left end, their centres on the row's centre line like the page's buttons, and the close button's centre 20 px from the left edge, so it sits at the centre of the window's rounded corner (`traffic_light_position` in `src-tauri/src/window.rs`); the row keeps 82 px clear for them; in full screen, where macOS hides them, the row keeps nothing clear and its left buttons stand 8 px from the window's edge, as the right ones do *(user, 2026-12-19: "as in full screen mode, the top row header's left side button did not align left like the right side buttons")*. The space the buttons take is `--pb-caption-right` / `--pb-caption-left` (`web/src/ui/desktop.ts`).

**The macOS menu bar** is the system's own (paperbank, File, Edit, View, Window, Help) with New Window (Cmd+N) first in File; it opens another reader window on the Library, as Ctrl+N does on Windows. On macOS the page does not also answer Cmd+N, so one press opens one window (`menu_with_new_window` in `src-tauri/src/lib.rs`, `web/src/ui/Navigator.tsx`).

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

**Seams.** Every server address in the web app goes through `server()` in `web/src/api.ts`. The shell sets `window.__PAPERBANK_BANKS__`, `__PAPERBANK_BANK__` and `__PAPERBANK_SERVER__` in an initialization script before the page loads. The server answers the desktop origins (`tauri://localhost`, `http(s)://tauri.localhost`) with CORS headers, exposes `Content-Range`, `Accept-Ranges` and `Content-Length` to them so pdf.js reads PDFs in ranges, and binds 127.0.0.1 only. Tauri commands are for the shell alone: `bank_states`, `bank_retry`, `connection_get` and `connection_set` (connection.json, from Settings and the setup guide), `host_key_known`, `host_key_scan` and `host_key_trust` (`~/.ssh/known_hosts`, from the guide's Host key step), `new_window`, and the window's own (minimise, maximise, close, drag, focus). Data never goes through `invoke`.

**Windows.** paperbank runs a library on Windows as on Linux and macOS: `src/paperbank/portable.py` holds what differs (file locks, detached children and stopping them, by-name links as hard links where symlinks are not allowed, process priority). Every text file paperbank reads or writes is UTF-8, said in so many words, and every Python child it starts (text extraction, page pictures, the MCP tools, the drop-in ingest) talks to it in UTF-8 through its pipes (`utf8_env`): Windows would otherwise use its ANSI code page (cp1252), and a paper whose text has a ligature such as "ﬁ" was refused as "text_extraction_failed" (found 2026-12-18 ingesting into a scratch library on this PC).

## Never

- Data passed through Tauri `invoke` commands (it would fork the app into a browser build and a desktop build).
- A server listening beyond 127.0.0.1, or answering CORS for any origin but the desktop webview's.
- A UI action with no route and no CLI verb behind it.
- Absolute server addresses stored inside notes.
- Reading `~/.ssh/config` for the app's ssh: its forwards for the same host (the user's own sessions) collide with the app's.
- A blocking dialog before the window: the window opens at once and says how the bank stands.
- A failure screen whose only ways on are Retry and the other device: every setting the failure can come from is editable on it.
- A device shown as not connected with no control beside it that connects it again.
- Trusting a host key the user has not been shown, or replacing a known host key that changed.
- An import that overwrites or deletes anything in the receiving library, or files a PDF that does not hash to its id.
- A Cloud / Local pill switch (*superseded* by the device picker).

## Status

- Built and run on Windows 11 (2026-12-18): the portable `src-tauri/target/release/paperbank.exe` connects to fornax and shows its library; Local serves `~/Documents/paperbank`.
- The fornax server runs the older reader (version 3) until this code is installed there and its serve restarted; until then `paperbank open` cannot move the app.
- macOS: built and run on an M1 MacBook Pro, macOS 26 (2026-12-19): `paperbank.app` and a `.dmg` (`pnpm desktop:bundle`); Cloud shows the fornax library, This device serves `~/Documents/paperbank`.
- Analysis of papers dropped on this device needs `pi` on this device; without it they are filed and left unanalysed.
- Not built: the frozen sidecar (the local bank needs a pip-installed paperbank).

## Where it lives

- `src-tauri/`: `lib.rs` (the banks, commands, `new_window` and `open_window`, the window used last, deep link, quitting), `hostkey.rs` (known_hosts: check, scan, trust), `banks.rs`, `connection.rs` (connection.json), `tunnel.rs` and `ssh.rs` (Cloud), `local.rs` (Local), `process.rs`, `window.rs` (the window, initialization script, links), `links.rs`; `tauri.conf.json`, `capabilities/default.json`.
- `web/src/ui/`: `banks.ts`, `BankGate.tsx`, `SetupGuide.tsx`, `DevicePicker.tsx`, `WindowControls.tsx`, `desktop.ts`, `Navigator.tsx`; `web/src/library/`: `copy.ts`, `CopyButton.tsx`, `CopyShown.tsx`; `web/src/api.ts` (`server`, `DESKTOP`, the event stream's `client=desktop`).
- `src/paperbank/`: `serve.py` (`APP_ORIGINS`, `cors`, `/api/ping` `apps`, `/api/bundle`), `notes/routes.py` (`events`, `apps`, `/api/navigate`, `/api/bundle`), `notes/attention.py` (`app_path`, `navigate`), `transfer.py`, `cli/bundles.py`, `cli/mcp.py`, `cli/library.py` (`cmd_open`), `portable.py`.

## Checks

- `tests/test_desktop.py`: navigation reaches a desktop app and is refused for a bad page; the desktop origin reads byte ranges; `paperbank mcp` lists and runs tools; a bundle moves a paper whole and twice changes nothing; a bundle whose PDF is not its id is refused; a new library answers before its first ingest.
- `tests/test_notes.py::test_desktop_origin_may_read`, `tests/test_cli.py::test_web_app_is_built_into_the_package`.
- `cd src-tauri && cargo test`: a deep link becomes the reader's address; only the app's origin stays in the window; serve's port is read past login output.
- `cd src-tauri && cargo test`: only a host name reaches `ssh-keyscan` (no option, no space).
- 2026-12-19 by hand on macOS 26 (M1): with fornax's line removed from `~/.ssh/known_hosts`, the window showed "Host key verification failed" with step 4 marked; Fetch host key listed ed25519, ecdsa and rsa with SHA256 fingerprints (ed25519 matched the pinned key), Trust this host added the three lines, Save and connect opened the Cloud library.
- 2026-12-18 by hand on Windows 11: the exe opened, connected to fornax over ssh with the key in connection.json and showed its 621 papers.
