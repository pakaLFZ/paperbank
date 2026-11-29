# Opening the reader in the user's browser

## Demand

- `paperbank` alone, or `paperbank open [id]`, opens the reader in the user's own browser while paperbank runs on a remote machine: through VS Code's command-line socket in a VS Code terminal, after folio's `folio open` *(from code)*.
- "on non vs code ssh it need to pop browser the moment the command is put in" *(user, 2026-11-29, after `tabula` sat silent in a plain ssh terminal: every VS Code socket on the machine was asked in turn and five live ones that never answered cost 5 s each)*.

## Behaviour

- **Plain ssh terminal** (`SSH_CONNECTION` or `SSH_TTY` set, no `VSCODE_IPC_HOOK_CLI`, `TERM_PROGRAM` not `vscode`): paperbank asks `folio opener` on the user's machine at once, through the session's return channel (`~/.folio/opener.json` holds its port and secret; `POST /open` with {"token", "url"}, 2 s at most), to open `http://localhost:<port><path>`. Answered: the envelope carries `url` and `"opened": "through your ssh session"`. Not answered: refusal `no_session_opener` at once, naming the `localhost` address and, as its fix, the one-time setup on the user's machine: keep `folio opener` running, and give the host's block of `~/.ssh/config` `LocalForward <port> 127.0.0.1:<port>` and `RemoteForward <channel port> 127.0.0.1:4329`. VS Code is not asked: a VS Code window elsewhere is not the screen the user typed on.
- **VS Code terminal**: unchanged. Each open goes to a fresh loopback port, VS Code is asked to open it, and the browser's page load is waited for (6 s, then 4 s on a second fresh port); otherwise the `ssh -L` line is given.
- tabula and folio follow the same rule, with the same opener and secret.

## Never

- Walking every VS Code socket on the machine from a plain ssh terminal: up to 5 s per live socket that never answers, then nothing opens.

## Status

- The browser pops from a plain ssh terminal only once the user's ssh config carries the return channel and `folio opener` runs on their machine.

## Where it lives

- `src/paperbank/sessionopen.py`, `cmd_open` in `src/paperbank/cli/library.py`, `src/paperbank/vscode.py`.

## Checks

- `tests/test_sessionopen.py`: plain ssh is told from a VS Code terminal; an answering opener is sent the `localhost` address with the secret; a wrong secret or no channel gives nothing; the settings need both port and token.
- `tests/test_open.py`: the VS Code path.
