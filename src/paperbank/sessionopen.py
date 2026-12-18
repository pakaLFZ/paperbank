"""Open an address in the browser of the machine an ssh session came from, through that session (folio's `folio opener`, also used by tabula).

The session carries two forwards set in the user's ssh config: the reader's port home (`LocalForward 8890 127.0.0.1:8890`) and a return channel to `folio opener` on the user's machine (`RemoteForward <port> 127.0.0.1:4329`). Both ends share a secret in `~/.folio/opener.json`, {"port": <return channel port>, "token": <secret>}. The opener is sent `POST /open` with {"token", "url"} and opens the url, given as `http://localhost:<port>/...`, in the user's browser. It opens nothing else, so a page elsewhere (a publisher's) goes as the reader's `/go?to=<page>`, which sends the browser on to it.
"""

from __future__ import annotations

import getpass
import json
import os
import socket
import urllib.parse
import urllib.request
from pathlib import Path

from .refusal import Refusal

ASK_S = 2.0
LAPTOP_OPENER_PORT = 4329


def opener_file() -> Path:
    return Path.home() / ".folio" / "opener.json"


def read_opener(path: Path | None = None) -> dict | None:
    """{"port", "token"} from the opener settings, or None when the file is missing, unreadable or incomplete."""
    try:
        parsed = json.loads((path or opener_file()).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    if isinstance(parsed, dict) and isinstance(parsed.get("port"), int) and isinstance(parsed.get("token"), str) and parsed["token"]:
        return {"port": parsed["port"], "token": parsed["token"]}
    return None


def over_ssh(env: dict | None = None) -> bool:
    env = os.environ if env is None else env
    return bool(env.get("SSH_CONNECTION") or env.get("SSH_TTY"))


def plain_ssh(env: dict | None = None) -> bool:
    """Whether this process runs in a plain ssh terminal, not one inside VS Code: there the user's browser is reached only through the session's opener, and a VS Code window elsewhere is not the user's screen."""
    env = os.environ if env is None else env
    return over_ssh(env) and not env.get("VSCODE_IPC_HOOK_CLI") and env.get("TERM_PROGRAM") != "vscode"


def through_reader(port: int, page: str) -> str:
    """The reader's address that sends the browser on to `page`, for a page the opener would not open itself."""
    return f"http://127.0.0.1:{port}/go?to={urllib.parse.quote(page, safe='')}"


def open_through_session(url: str, opener: dict | None = None) -> str | None:
    """Ask the opener to open `url` (`http://127.0.0.1:N/...`); the address opened, or None when there is no channel or it refused."""
    opener = opener or read_opener()
    if opener is None:
        return None
    address = url.replace("//127.0.0.1:", "//localhost:")
    body = json.dumps({"token": opener["token"], "url": address}).encode()
    request = urllib.request.Request(f"http://127.0.0.1:{opener['port']}/open", body, {"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(request, timeout=ASK_S) as answer:
            return address if answer.status == 200 else None
    except OSError:
        return None


def why_unopened(opener: dict | None = None) -> str:
    """Why the opener did not open a page: no settings on this machine, no channel in this session, or a channel on which `folio opener` does not answer."""
    opener = opener or read_opener()
    if opener is None:
        return "this machine has no ~/.folio/opener.json, so it knows no channel to `folio opener` on your machine"
    try:
        socket.create_connection(("127.0.0.1", opener["port"]), timeout=ASK_S).close()
    except OSError:
        return f"this ssh session carries no channel to `folio opener` on your machine (nothing listens on port {opener['port']})"
    return f"the channel on port {opener['port']} is open but `folio opener` does not answer on it: it is not running on your machine, or another ssh session holds that port"


def open_or_refuse(addresses: list[str], port: int, links: list[str], meanwhile: str, **given: object) -> list[str]:
    """Open every address through the session's opener and return them as opened; refuse at the first one it does not open, with the links that work meanwhile, why it failed, and the setup that makes it."""
    opened = []
    for address in addresses:
        home = open_through_session(address)
        if home is None:
            raise Refusal("no_session_opener", f"{why_unopened()}; {meanwhile}", setup_lines(port, socket.gethostname()),
                          links=links, opened=opened, **given)
        opened.append(home)
    return opened


def setup_lines(port: int, host: str) -> str:
    """The one-time setup on the user's machine that makes every later open pop the browser from a plain ssh terminal."""
    opener = read_opener()
    channel = f"RemoteForward {opener['port']} 127.0.0.1:{LAPTOP_OPENER_PORT}" if opener else f"RemoteForward <port from folio opener setup> 127.0.0.1:{LAPTOP_OPENER_PORT}"
    first = "" if opener else " (run `folio opener setup <ssh-host>` there first)"
    return f"on your machine run `paperbank connect {getpass.getuser()}@{host}`: it reconnects over ssh, forwards port {port} and opens the reader there, with no VS Code and no ssh config\n  or, to have this command pop the browser itself, keep `folio opener` running on your machine, and give the {host} block of its ~/.ssh/config\n    LocalForward {port} 127.0.0.1:{port}\n    {channel}\n  then reconnect{first}"
