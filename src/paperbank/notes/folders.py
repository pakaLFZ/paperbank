"""The Topics page's data: every library paper grouped by topic (topics.py) from what index.db holds of it, with the reader's merged topics, kept until the library, its tags, a title or a merge changes."""

from __future__ import annotations

import hashlib
import json

from .. import topics

KEPT: dict[str, list[dict]] = {}
MERGES = "topic_merges"


def documents(conn, titles: dict[str, str]) -> list[dict]:
    docs = {}
    for row in conn.execute("SELECT id, title, year FROM papers WHERE kind != 'supporting-information' OR kind IS NULL"):
        docs[row[0]] = {
            "id": row[0],
            "title": titles.get(row[0]) or row[1] or "",
            "year": row[2],
            "text": "",
            "tags": [],
        }
    for paper, abstract in conn.execute("SELECT id, abstract FROM papers_fts"):
        if paper in docs and abstract:
            docs[paper]["text"] += abstract + " "
    for paper, text in conn.execute("SELECT id, text FROM claims"):
        if paper in docs:
            docs[paper]["text"] += text + " "
    for paper, tag in conn.execute("SELECT id, tag FROM tags ORDER BY id, tag"):
        if paper in docs:
            docs[paper]["tags"].append(tag)
    return list(docs.values())


def merges(notes) -> dict[str, list[str]]:
    """The topics the reader merged ({"Cavity": ["pore", "porous", ...]}), kept in notes.db with the other settings."""
    try:
        kept = json.loads(notes.setting(MERGES, "{}"))
    except json.JSONDecodeError:
        return {}
    return kept if isinstance(kept, dict) else {}


def set_merge(notes, name: str, words: list[str]) -> dict[str, list[str]]:
    kept = merges(notes)
    if words:
        kept[name] = words
    else:
        kept.pop(name, None)
    notes.set_setting(MERGES, json.dumps(kept, ensure_ascii=False))
    return kept


def folders(conn, notes) -> list[dict]:
    docs = documents(conn, notes.titles())
    merged = merges(notes)
    key = hashlib.sha256(json.dumps([docs, merged], sort_keys=True).encode()).hexdigest()
    if key not in KEPT:
        KEPT.clear()
        KEPT[key] = topics.folders(docs, merged)
    return KEPT[key]
