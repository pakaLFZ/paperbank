"""The Folders page's data: every library paper grouped by topic (topics.py) from what index.db holds of it, kept until the library, its tags or a title changes."""

from __future__ import annotations

import hashlib
import json

from .. import topics

KEPT: dict[str, list[dict]] = {}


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


def folders(conn, titles: dict[str, str]) -> list[dict]:
    docs = documents(conn, titles)
    key = hashlib.sha256(json.dumps(docs, sort_keys=True).encode()).hexdigest()
    if key not in KEPT:
        KEPT.clear()
        KEPT[key] = topics.folders(docs)
    return KEPT[key]
