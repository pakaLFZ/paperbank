# Opening pages in the user's browser

## Demand

- `paperbank` alone, or `paperbank open [id]`, opens the reader in the user's own browser while paperbank runs on a remote machine: through VS Code's command-line socket in a VS Code terminal, after folio's `folio open` *(from code)*.
- "on non vs code ssh it need to pop browser the moment the command is put in" *(user, 2026-11-29, after `tabula` sat silent in a plain ssh terminal: every VS Code socket on the machine was asked in turn and five live ones that never answered cost 5 s each)*.
- Every command that opens something in the user's browser works from a plain ssh terminal, not only from a VS Code terminal, the way tabula does, with the same opener and settings so nothing is set up twice *(user, 2026-12-03, after `paperbank request open --batch <name>` did nothing useful over plain ssh)*.
- "why is paperbank opening command not as good as tabula, learn from tabula then reinstall paperbank" *(user, 2026-12-03, after bare `paperbank` printed a one-line JSON refusal where tabula prints the clickable link and the setup lines; the session's channel port was listening but `folio opener` did not answer on it, which the refusal misreported as no channel)*.
- "paperbank is not tabula nor folio. I asked u to learn their way of allowing me to use paperbank command to reestablish connection via ssh without the need of vs code" *(user, 2026-12-03, on the change above: only the wording had changed, and the fix still needed folio's opener)*. folio's way is `folio connect <ssh-host>`, run on the user's machine.

## Behaviour

- Two commands open pages: `paperbank` / `paperbank open [id]` (the reader) and `paperbank request open --batch <name>` (each pending paper's publisher page). Both choose the same way.
- **Plain ssh terminal** (`SSH_CONNECTION` or `SSH_TTY` set, no `VSCODE_IPC_HOOK_CLI`, `TERM_PROGRAM` not `vscode`): VS Code is not asked; a VS Code window elsewhere is not the screen the user typed on. paperbank asks `folio opener` on the user's machine at once, through the session's return channel (`~/.folio/opener.json` holds its port and secret; `POST /open` with {"token", "url"}, 2 s at most), to open `http://localhost:<port><path>`. `folio opener` opens only `http://localhost:N/...`, so a publisher page goes as the reader's `/go?to=<page>`, which answers `302` to that `https://` page (serve starts first if needed). Answered: the envelope says `"opened": "through your ssh session"` (reader) or `"through": "your ssh session"` (requests). Not answered: refusal `no_session_opener` at once, naming the `localhost` address (or the publisher `urls`) and, as its fix, the one-time setup on the user's machine: keep `folio opener` running, and give the host's block of `~/.ssh/config` `LocalForward <port> 127.0.0.1:<port>` and `RemoteForward <channel port> 127.0.0.1:4329`.
- **VS Code terminal**: the reader goes to a fresh loopback port, VS Code is asked to open it, and the browser's page load is waited for (6 s, then 4 s on a second fresh port); publisher pages go to VS Code in one request. When VS Code does not open it and the process runs over ssh, the session's opener is asked, as tabula does; otherwise `no_vscode_window` or `not_loaded` with the `ssh -L` line.
- The refusal's `missing` says which failed: no `~/.folio/opener.json`; nothing listens on the channel port; or the port listens and `folio opener` does not answer (not running, or another ssh session holds the port). Its `links` are the addresses to open by hand.
- Run by a person in a terminal (stdout is a tty), `open` and `request open` print as tabula does instead of the envelope: each address alone on its own line, ready to click; then `opened the reader in your own browser through ...` (or the publisher-page count, the inbox and `paperbank ingest --analyse`); on a refusal, why and `to fix:` with the setup lines one per line. Exit status stays 0 or 2. Pipes and agents keep the JSON envelope.
- After the opener accepts the reader's address, paperbank waits up to 6 s for a browser page load on the reader's port (`/api/ping` gives the count before, `/api/open-port/wait` waits past it). Loaded: `opened the reader ...`. Not loaded: refusal `not_loaded` (exit 2) saying the ssh session does not forward the port, with the link and, as fix, `LocalForward <port> 127.0.0.1:<port>` for the host's block of `~/.ssh/config`, then reconnect *(user, 2026-12-03: the opener popped a tab at `http://localhost:8890/` that could not be reached, while paperbank said "opened"; tabula loaded through its forwarded 4321 in the same session; the user chose to add the forward)*.
- **`paperbank connect <ssh-host>`**, run on the user's own machine (paperbank installed there; it needs only Python and jsonschema), as folio's `folio connect`: `ssh <host> "bash -lc 'paperbank serve --ensure'"` starts or finds the reader on the host and its envelope gives the port; `ssh -N -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 -L <local>:127.0.0.1:<port> <host>` forwards it (local port = the host's, else a free one, or `--local-port`); once `/api/ping` answers through the forward (20 s at most) the browser opens `http://localhost:<local>/` and it prints `opened ... (forwarded to <host> port <port>); Ctrl-C closes the forward`. Ctrl-C closes the forward (`forward closed`, exit 0); a forward that drops prints `run paperbank connect <host> again` (exit 1). No VS Code, no ssh config, no opener. It prints plain lines, never an envelope.
- On the host, a plain-ssh open that the opener does not answer names `paperbank connect <user>@<host>` first in its fix, then the opener setup.
- tabula and folio follow the same rule, with the same opener and secret.
- `serve`'s reader version is 3 (`/go`); an older running serve is refused as `serve_too_old` with the command that stops it.

## Never

- Walking every VS Code socket on the machine from a plain ssh terminal: up to 5 s per live socket that never answers, then nothing opens.
- A browser started on the remote machine, or a silent no-op.
- A JSON blob as the only answer to a person at a terminal, or a reason that blames a missing channel when the channel listens and the opener is silent.
- A `/go` that sends the browser anywhere but an `https://` page.

## Status

- The browser pops from a plain ssh terminal only once the user's ssh config carries the return channel and `folio opener` runs on their machine.

## Where it lives

- `src/paperbank/sessionopen.py` (`open_or_refuse`, `why_unopened`, `through_reader`), `src/paperbank/cli/terminal.py` (the terminal lines), `src/paperbank/cli/connect.py` (`paperbank connect`), `cmd_open` and `ready_serve` in `src/paperbank/cli/library.py`, `cmd_request` in `src/paperbank/cli/requests.py`, `/go` in `src/paperbank/serve.py`, `src/paperbank/vscode.py`.

## Checks

- `tests/test_sessionopen.py`: plain ssh is told from a VS Code terminal; an answering opener is sent the `localhost` address with the secret; a wrong secret or no channel gives nothing; the settings need both port and token; a publisher page goes as a `/go` address folio's opener accepts; `request open` and `open` in plain ssh go through a fake opener and never ask VS Code; no channel refuses with the setup lines; a VS Code terminal with no window falls back to the opener; the three reasons (no settings, no channel, silent channel) are told apart; a person at a terminal gets the link first, why, and the setup lines one per line, or the opened line; a pipe keeps the envelope with `links`.
- `tests/test_connect.py`: the port is read past login-shell output; the forward stays on loopback; a fake ssh whose forward answers opens the browser and reports the forward's end.
- 2026-12-03 by hand on Fornax: `paperbank connect li.fuzhi@fornax.nus.edu.sg --local-port 18890 --no-open` (ssh back into the same host) forwarded the reader (`/api/ping` answered on 18890), Ctrl-C printed `forward closed`, and 18890 was free afterwards.
- `tests/test_open.py`: the VS Code path; `/go` redirects only to `https://` pages.
