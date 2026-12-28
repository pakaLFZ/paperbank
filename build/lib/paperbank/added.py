"""When a paper entered this library: the `at` of the first event in its folder's events.jsonl (written by `Store.event` when the paper is filed, and carried along when a bundle copies the folder). Read again only when the file changes."""

from __future__ import annotations

import json
from pathlib import Path

SEEN: dict[Path, tuple[float, str | None]] = {}


def added_at(folder: Path | None) -> str | None:
    if folder is None:
        return None
    events = folder / "events.jsonl"
    try:
        stamp = events.stat().st_mtime
    except OSError:
        return None
    if events in SEEN and SEEN[events][0] == stamp:
        return SEEN[events][1]
    first = None
    with events.open(encoding="utf-8") as lines:
        for line in lines:
            try:
                event = json.loads(line)
            except ValueError:
                continue
            if isinstance(event, dict) and event.get("at"):
                first = str(event["at"])
                break
    SEEN[events] = (stamp, first)
    return first
