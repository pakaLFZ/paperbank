# The desktop app: Tauri v2, local and fully agentic

## Demand

- "design it to make it has the potential to be made into a rust app with tauri v2. go install and take refrence of the tauri skill" *(user, 2026-11-28)*
- "the tauri app is like a local one, but also fully agentic" *(user, 2026-11-28)*. Reading: a desktop app that runs on the user's own machine with their own library, and that an agent can operate as completely as the user can: read and write the library and notes, see what the user is reading, and take the app to a paper, page or note.
- "make it a proper package for easy publish" *(user, 2026-11-28)*: the Python package is what the desktop app starts, so it must install from a wheel with the web app inside.

## Behaviour (the design)

**Three layers, one contract.**

| layer | today | in the desktop app |
|---|---|---|
| UI | the web app in `web/`, built into `src/paperbank/web` | the same build, loaded by Tauri's webview as `frontendDist` |
| server | `paperbank serve` (Python, 127.0.0.1) | the same server, started by the app as a sidecar on a free loopback port; later replaced by Rust route by route |
| library | the data root, `notes.db`, the index | unchanged: the same root and config resolution (`$PAPERBANK_CONFIG`, `./paperbank.json`, `~/.config/paperbank/config.json`) |

The contract between UI and server is the HTTP API in `src/paperbank/notes/routes.py`'s docstring and `serve.py`, plus the server-sent event stream. The contract for agents is the CLI's JSON envelopes. A Rust server is a drop-in once it answers the same routes with the same JSON; nothing in the web app changes.

**Seams already in place.**

- Every server address in the web app goes through `server()` in `web/src/api.ts`. In a browser it is relative; the desktop shell sets `window.__PAPERBANK_SERVER__` (e.g. `http://127.0.0.1:8891`) in an initialization script before the page loads.
- The server answers the desktop webview's origins (`tauri://localhost`, `http://tauri.localhost`, `https://tauri.localhost`) with CORS headers and preflight replies, and no other origin. It binds 127.0.0.1 only.
- Stored addresses inside notes are server-relative (`/files/<sha256>/<name>`, `/read/<paper id>`), so a note written in the browser reads the same in the desktop app.
- PDFs are served in byte ranges and cached for good, so a local webview opens large papers quickly.
- The wheel carries the built web app; `pip install paperbank` is enough to run the server the app starts.

**The shell (Tauri v2), following the tauri-v2 skill.**

- `src-tauri/` beside `web/`: `main.rs` only calls `app_lib::run()`; everything lives in `lib.rs` (the skill's mobile-safe split).
- `tauri.conf.json`: `build.frontendDist = "../src/paperbank/web"`, `build.devUrl = "http://localhost:5173"` with `beforeDevCommand = "pnpm --dir web dev"`; one window `main`; `bundle.externalBin = ["binaries/paperbank-server"]`.
- The sidecar is the Python server frozen into one binary per platform (`binaries/paperbank-server-<target triple>`, as Tauri requires), started in `setup` with `app.shell().sidecar("paperbank-server").args(["serve", "--port", <free port>])`, stopped with the app.
- `capabilities/default.json`: `core:default`, `shell:allow-execute` for the sidecar only, `dialog:default` (adding PDFs), `opener:default` (links out). Nothing else: the webview reaches the library only through the server.
- Tauri commands are for the shell only (a native file dialog to add PDFs, revealing a file, the window). Data never goes through `invoke`, so the browser and desktop builds stay one app.
- A deep link `paperbank://read/<paper id>?page=N&note=<id>` opens the app at that place (`tauri-plugin-deep-link`).

**Fully agentic.** Everything the user can do in the app is a route an agent can call and a CLI verb an agent can run, and every write, from either side, is an event both see at once.

| agent wants to | how |
|---|---|
| read and search the library, papers, pages | `paperbank search`, `show`, `read` (CLI); `GET /api/library`, `/api/paper/<id>` |
| read, write, answer, follow notes | `paperbank notes search/show/reply/watch/export`; the app shows agent replies live through `/api/events` |
| attach a file or name a paper in a reply | `POST /api/files`, then `[@Label](/read/<id>)` or `![name](/files/...)` in the reply's Markdown |
| see what the user is reading | `paperbank viewing` → `GET /api/viewing`: paper, page, selected words (posted by the app as they change; `reader/agent-attention.md`) |
| show the user a place | `paperbank invite <id> ['sentence']`: a notification; on Show me the app scrolls there and lights the words up (`reader/agent-attention.md`) |
| take the app somewhere | `paperbank open <id> [--page N] [--note ID]` → `POST /api/navigate`, which the running app receives as an event and follows; with no app running it starts one (desktop) or opens the browser (as today) |
| use it as tools | an MCP stdio server exposing the CLI verbs as tools, the same functions behind both (folio's `mcp` design) |

## Never

- Data passed through Tauri `invoke` commands (it would fork the app into a browser build and a desktop build).
- A server listening beyond 127.0.0.1, or answering CORS for any origin but the desktop webview's.
- A UI action with no route and no CLI verb behind it: what an agent cannot do, the app does not do either.
- Absolute server addresses stored inside notes.

## Status

- Built: `server()` seam, desktop-origin CORS with preflight, byte ranges and caching for PDFs, server-relative addresses in notes, a wheel with the web app inside (`python -m build`, `twine check` passes, installs and runs in a clean environment).
- Not built: `src-tauri/` (this machine has no Rust toolchain, so nothing there could be compiled or checked), the frozen sidecar binary, `POST /api/navigate` and its CLI verbs, the deep link, the MCP server.

## Where it lives

- `web/src/api.ts` (`server`), `src/paperbank/serve.py` (`APP_ORIGINS`, `cors`, `do_OPTIONS`, `send_pdf`), `src/paperbank/notes/routes.py` (`events`), `pyproject.toml`, `MANIFEST.in`.
- Reference: the `tauri-v2` skill (installed in `~/.claude/skills/tauri-v2`, from github.com/nodnarbnitram/claude-code-extensions): sidecars in `references/advanced-runtime-reference.md`, capabilities in `references/capabilities-reference.md`. Tauri v2 docs: https://v2.tauri.app/develop/sidecar/, https://v2.tauri.app/security/capabilities/.

## Checks

- `tests/test_notes.py::test_desktop_origin_may_read`, `tests/test_notes.py::test_attached_files_and_pdf_ranges`, `tests/test_cli.py::test_web_app_is_built_into_the_package`.
