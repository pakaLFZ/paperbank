"""The agent guide in skill.md, a copy of skills/paperbank/SKILL.md that travels with the package: the part before its first `## <topic>: <title>` heading is the start, and each such heading begins a topic."""

from __future__ import annotations

import re
from pathlib import Path

from .refusal import Refusal

FIRST = 'Agents: run "paperbank skill" first'
GUIDE = Path(__file__).with_name("skill.md")
TOPIC = re.compile(r"^(?=## [a-z-]+: )", re.MULTILINE)
TOPIC_OF = {
    "openalex": "openalex",
    "request": "requests",
    "folder": "folders",
    "topics": "folders",
    "links": "links",
    "zotero": "zotero",
    "ingest": "ingest",
    "review": "ingest",
    "analyse": "ingest",
    "notes": "notes",
}


def text(asked: str | None = None) -> str:
    """What `paperbank skill [topic | all]` prints."""
    guide = re.sub(r"\A---\n.*?\n---\n+", "", GUIDE.read_text(encoding="utf-8"), flags=re.DOTALL)
    if asked == "all":
        return guide
    start, *topics = TOPIC.split(guide)
    if not asked:
        return start.rstrip() + "\n"
    names = []
    for topic in topics:
        name = topic[3:topic.index(":")]
        if name == asked:
            return topic.rstrip() + "\n"
        names.append(name)
    raise Refusal("unknown_topic", f"a topic of the skill: {', '.join(names)}, or all", "paperbank skill", given=asked)


def pointer(command: str) -> str:
    """The line on stderr that names the topic explaining `paperbank <command>`; empty when none does."""
    topic = TOPIC_OF.get(command)
    return f"Guide: paperbank skill {topic}\n" if topic else ""
