# Opening pages in the user's browser

## Demand

- `paperbank` alone, or `paperbank open [id]`, opens the reader in the user's own browser while paperbank runs on a remote machine: through VS Code's command-line socket in a VS Code terminal, after folio's `folio open` *(from code)*.
- "on non vs code ssh it need to pop browser the moment the command is put in" *(user, 2026-11-29, after `tabula` sat silent in a plain ssh terminal: every VS Code socket on the machine was asked in turn and five live ones that never answered cost 5 s each)*.
- Every command that opens something in the user's browser works from a plain ssh terminal, not only from a VS Code terminal, the way tabula does, with the same opener and settings so nothing is set up twice *(user, 2026-12-03, after `paperbank request open --batch <name>` did nothing useful over plain ssh)*.

## Behaviour

- Two commands open pages: `paperbank` / `paperbank open [id]` (the reader) and `paperbank request open --batch <name>` (each pending paper's publisher page). Both choose the same way.
- **Plain ssh terminal** (`SSH_CONNECTION` or `SSH_TTY` set, no `VSCODE_IPC_HOOK_CLI`, `TERM_PROGRAM` not `vscode`): VS Code is not asked; a VS Code window elsewhere is not the screen the user typed on. paperbank asks `folio opener` on the user's machine at once, through the session's return channel (`~/.folio/opener.json` holds its port and secret; `POST /open` with {"token", "url"}, 2 s at most), to open `http://localhost:<port><path>`. `folio opener` opens only `http://localhost:N/...`, so a publisher page goes as the reader's `/go?to=<page>`, which answers `302` to that `https://` page (serve starts first if needed). Answered: the envelope says `"opened": "through your ssh session"` (reader) or `"through": "your ssh session"` (requests). Not answered: refusal `no_session_opener` at once, naming the `localhost` address (or the publisher `urls`) and, as its fix, the one-time setup on the user's machine: keep `folio opener` running, and give the host's block of `~/.ssh/config` `LocalForward <port> 127.0.0.1:<port>` and `RemoteForward <channel port> 127.0.0.1:4329`.
- **VS Code terminal**: the reader goes to a fresh loopback port, VS Code is asked to open it, and the browser's page load is waited for (6 s, then 4 s on a second fresh port); publisher pages go to VS Code in one request. When VS Code does not open it and the process runs over ssh, the session's opener is asked, as tabula does; otherwise `no_vscode_window` or `not_loaded` with the `ssh -L` line.
- tabula and folio follow the same rule, with the same opener and secret.
- `serve`'s reader version is 3 (`/go`); an older running serve is refused as `serve_too_old` with the command that stops it.

## Never

- Walking every VS Code socket on the machine from a plain ssh terminal: up to 5 s per live socket that never answers, then nothing opens.
- A browser started on the remote machine, or a silent no-op.
- A `/go` that sends the browser anywhere but an `https://` page.

## Status

- The browser pops from a plain ssh terminal only once the user's ssh config carries the return channel and `folio opener` runs on their machine.

## Where it lives

- `src/paperbank/sessionopen.py` (`open_or_refuse`, `through_reader`), `cmd_open` and `ready_serve` in `src/paperbank/cli/library.py`, `cmd_request` in `src/paperbank/cli/requests.py`, `/go` in `src/paperbank/serve.py`, `src/paperbank/vscode.py`.

## Checks

- `tests/test_sessionopen.py`: plain ssh is told from a VS Code terminal; an answering opener is sent the `localhost` address with the secret; a wrong secret or no channel gives nothing; the settings need both port and token; a publisher page goes as a `/go` address folio's opener accepts; `request open` and `open` in plain ssh go through a fake opener and never ask VS Code; no channel refuses with the setup lines; a VS Code terminal with no window falls back to the opener.
- `tests/test_open.py`: the VS Code path; `/go` redirects only to `https://` pages.
