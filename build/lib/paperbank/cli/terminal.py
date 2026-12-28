"""What `open` and `request open` say when a person runs them in a terminal, after tabula: each address alone on its own line, ready to click, then plain lines on what happened and what fixes it. Pipes and agents keep the JSON envelope."""

from __future__ import annotations

import sys

from ..refusal import Refusal


def wanted(args) -> bool:
    return sys.stdout.isatty() and (args.command == "open" or (args.command == "request" and args.action == "open"))


def say_done(data: dict) -> int:
    if "urls" in data:
        lines = list(data["urls"])
        if not data["urls"]:
            lines.append(f"  {data['note']}")
        else:
            through = data.get("through", "VS Code")
            lines.append(f"  opened {data['opened']} publisher pages in your browser through {through}; save each PDF to {data['upload_to']}, then run `{data['then']}`")
    elif data.get("opened") == "in the desktop app":
        lines = [f"  opened {data['path']} in the paperbank desktop app"]
    else:
        through = data.get("opened", "through VS Code")
        lines = [data["url"], f"  opened the reader in your own browser {through}"]
    print("\n".join(lines))
    return 0


def say_refused(refusal: Refusal) -> int:
    lines = list(refusal.given.get("links") or refusal.given.get("urls") or [])
    lines.append(f"  {refusal.missing}")
    lines.append(f"  to fix: {refusal.fix}")
    print("\n".join(lines))
    return 2
