"""Ask the user's VS Code window to open an address on their own machine (`paperbank open`), the way folio does
(folio spec/live/vscode-open.md, packages/core/src/editorcli.ts, packages/server/src/editoropen.ts).

VS Code forwards a port only for an open request that carries allowTunneling, and only its command-line socket
gives that: an HTTP `POST /` with the JSON body {"type": "openExternal", "uris": [URL]} over the unix socket, after
which VS Code asks the user's machine to forward the port and open the page. A `200 OK` status line is the only
answer that counts as accepted. The socket a process inherits in VSCODE_IPC_HOOK_CLI goes stale (VS Code makes one
per window and per reconnect and never deletes the old files), so it is asked first and then every
vscode-ipc-*.sock in its folder and in $XDG_RUNTIME_DIR, newest first. A socket nobody listens on is passed over;
the first one that answers decides, so a refusal is not retried on other windows. Each answer is waited for at most
ANSWER_S. The `code` command is not used: it can wait forever on a socket that accepts and never replies.

Several addresses go in one request: VS Code opens the `uris` of one request one after another, awaiting each, and
answers only when all are open. Separate requests sent close together lose all but the first. A request with no
uris is answered at once, so it finds the live window before the long request is sent, and the long request is
waited for up to MANY_S, never re-sent to another window.
"""

from __future__ import annotations

import json
import os
import re
import socket
from pathlib import Path

ENV = "VSCODE_IPC_HOOK_CLI"
NAME = re.compile(r"^vscode-ipc-.*\.sock$")
ANSWER_S = 5.0
ANSWER_LIMIT = 64 * 1024
MANY_S = 600.0


def open_request(urls: list[str]) -> bytes:
    """The whole HTTP message VS Code's own `code` shim sends to open addresses."""
    body = json.dumps({"type": "openExternal", "uris": urls}).encode()
    head = ("POST / HTTP/1.1\r\nHost: localhost\r\nContent-Type: application/json\r\nAccept: application/json\r\n"
            f"Connection: close\r\nContent-Length: {len(body)}\r\n\r\n").encode()
    return head + body


def accepted(answer: bytes) -> bool:
    return re.fullmatch(rb"HTTP/1\.[01] 200 OK", answer.split(b"\r\n", 1)[0]) is not None


def sockets(env: dict) -> list[str]:
    """The inherited socket first, then every vscode-ipc-*.sock in the runtime folders, newest first."""
    inherited = env.get(ENV) or None
    runtime = env.get("XDG_RUNTIME_DIR") or f"/run/user/{os.getuid()}"
    found = []
    for folder in dict.fromkeys(f for f in (inherited and str(Path(inherited).parent), runtime) if f):
        try:
            names = os.listdir(folder)
        except OSError:
            continue
        for name in filter(NAME.match, names):
            path = os.path.join(folder, name)
            try:
                found.append((os.stat(path).st_mtime, path))
            except OSError:
                continue
    ordered = [path for _, path in sorted(found, reverse=True)]
    return list(dict.fromkeys(([inherited] if inherited else []) + ordered))


def ask(path: str, message: bytes, timeout: float) -> bytes | None:
    """Send one request and collect the answer; None when nobody listens or nobody answers in time."""
    try:
        with socket.socket(socket.AF_UNIX) as sock:
            sock.settimeout(timeout)
            sock.connect(path)
            sock.sendall(message)
            chunks, size = [], 0
            while chunk := sock.recv(65536):
                size += len(chunk)
                if size <= ANSWER_LIMIT:
                    chunks.append(chunk)
            return b"".join(chunks)
    except OSError:
        return None


def open_in_editor(url: str, env: dict | None = None, timeout: float = ANSWER_S) -> str | None:
    """The socket whose VS Code accepted the open request, or None when none did."""
    return first_accepting([url], env, timeout)


def live_window(env: dict | None = None, timeout: float = ANSWER_S) -> str | None:
    """The first socket whose VS Code answers an empty open request, or None."""
    return first_accepting([], env, timeout)


def first_accepting(urls: list[str], env: dict | None, timeout: float) -> str | None:
    message = open_request(urls)
    for path in sockets(dict(os.environ if env is None else env)):
        answer = ask(path, message, timeout)
        if answer is None or not answer:
            continue
        return path if accepted(answer) else None
    return None


def open_all(urls: list[str], env: dict | None = None) -> dict | None:
    """Open every address in one request to the live window; None when no window answers.

    {"socket", "answered"}: answered is False when VS Code was still opening (for instance waiting on the user to
    confirm an external site) after MANY_S; it keeps opening the rest on its own."""
    window = live_window(env)
    if window is None:
        return None
    answer = ask(window, open_request(urls), MANY_S)
    return {"socket": window, "answered": bool(answer) and accepted(answer)}
