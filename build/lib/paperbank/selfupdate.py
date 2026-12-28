"""Bring an installed paperbank up to the newest on GitHub, then restart its reader. Run as `paperbank update [--restart]`, or by the desktop app as a plain script piped to the Python that runs paperbank (`python - --restart`): it imports nothing of paperbank's, so a paperbank too old to have this file is updated by it all the same. Prints one JSON envelope.

How paperbank was installed (its `direct_url.json`) decides how it is updated:
  from a git checkout (pip install <dir>)        that checkout's main fast-forwarded to GitHub's, then pip install <dir>
  from a git checkout, editable (pip install -e) left alone: a developer's working tree is theirs to update
  anything else (pip install git+https://..., a wheel)   pip install --upgrade git+https://github.com/pakaLFZ/paperbank.git
A checkout whose main has commits GitHub lacks, or uncommitted changes in the way, is refused and never reset.
"""

from __future__ import annotations

import json
import os
import signal
import subprocess
import sys
import time
from importlib import metadata
from pathlib import Path
from urllib.parse import unquote, urlparse
from urllib.request import url2pathname

SOURCE = "https://github.com/pakaLFZ/paperbank.git"
BRANCH = "main"
SERVE = "paperbank.cli.main serve"


class Refused(Exception):
    def __init__(self, missing: str, fix: str) -> None:
        super().__init__(missing)
        self.missing = missing
        self.fix = fix


def run(command: list[str], cwd: Path | None = None) -> str:
    done = subprocess.run(command, cwd=cwd, capture_output=True, text=True, stdin=subprocess.DEVNULL)
    if done.returncode:
        last = (done.stderr or done.stdout).strip().splitlines()
        raise Refused(f"{' '.join(command)} to succeed ({last[-1] if last else done.returncode})",
                      f"run it by hand{f' in {cwd}' if cwd else ''} and fix what it says")
    return done.stdout.strip()


def installed_from() -> dict:
    try:
        text = metadata.distribution("paperbank").read_text("direct_url.json")
    except metadata.PackageNotFoundError:
        raise Refused("an installed paperbank for this Python", f"{sys.executable} -m pip install git+{SOURCE}") from None
    return json.loads(text) if text else {}


def checkout_of(url: str) -> Path:
    return Path(url2pathname(unquote(urlparse(url).path)))


def update() -> dict:
    origin = installed_from()
    url = origin.get("url", "")
    if url.startswith("file:"):
        checkout = checkout_of(url)
        if origin.get("dir_info", {}).get("editable"):
            return {"updated": False, "how": "editable", "checkout": str(checkout),
                    "reason": "a developer's editable install: update its checkout with git"}
        if (checkout / ".git").exists():
            if "origin" not in run(["git", "remote"], checkout).split():
                run(["git", "remote", "add", "origin", SOURCE], checkout)
            before = run(["git", "rev-parse", "HEAD"], checkout)
            run(["git", "fetch", "--quiet", "origin", BRANCH], checkout)
            if run(["git", "rev-parse", "--abbrev-ref", "HEAD"], checkout) != BRANCH:
                raise Refused(f"the checkout at {checkout} on branch {BRANCH}", f"cd {checkout} && git switch {BRANCH}")
            ahead = run(["git", "rev-list", "--count", f"origin/{BRANCH}..HEAD"], checkout)
            if ahead != "0":
                raise Refused(f"the checkout at {checkout} without commits GitHub lacks ({ahead})", f"cd {checkout} && git push, then update again")
            run(["git", "merge", "--ff-only", "--quiet", f"origin/{BRANCH}"], checkout)
            after = run(["git", "rev-parse", "HEAD"], checkout)
            if after != before:
                run([sys.executable, "-m", "pip", "install", "--quiet", str(checkout)])
            return {"updated": after != before, "how": "checkout", "checkout": str(checkout), "from": before[:12], "to": after[:12]}
    run([sys.executable, "-m", "pip", "install", "--quiet", "--upgrade", f"git+{SOURCE}@{BRANCH}"])
    return {"updated": True, "how": "pip"}


def serving() -> list[int]:
    if os.name != "posix":
        return []
    found = subprocess.run(["pgrep", "-u", str(os.getuid()), "-f", SERVE], capture_output=True, text=True)
    pids = []
    for line in found.stdout.split():
        if line.isdigit() and int(line) != os.getpid():
            pids.append(int(line))
    return pids


def restart() -> dict:
    """Stop this user's running readers, wait until each is gone, and start one again with `serve --ensure`."""
    stopped = serving()
    for pid in stopped:
        os.kill(pid, signal.SIGTERM)
    deadline = time.monotonic() + 15
    while any(Path(f"/proc/{pid}").exists() or alive(pid) for pid in stopped):
        if time.monotonic() > deadline:
            raise Refused(f"the old reader (pids {stopped}) to stop", f"kill {' '.join(map(str, stopped))}, then paperbank serve --ensure")
        time.sleep(0.2)
    started = run([sys.executable, "-m", "paperbank.cli.main", "serve", "--ensure"])
    return {"stopped": stopped, "serve": json.loads(started.splitlines()[-1]).get("data")}


def alive(pid: int) -> bool:
    try:
        os.kill(pid, 0)
    except OSError:
        return False
    return True


def main(argv: list[str]) -> int:
    try:
        data = update()
        if "--restart" in argv and data.get("updated"):
            data["restart"] = restart()
        print(json.dumps({"ok": True, "command": "update", "data": data, "warnings": []}))
        return 0
    except Refused as refused:
        print(json.dumps({"ok": False, "command": "update", "error": {"code": "update_refused", "missing": refused.missing, "fix": refused.fix}}))
        return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
