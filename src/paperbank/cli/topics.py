"""paperbank topics and paperbank pin: the Topics page and the pins of the reader, for agents.

  topics                  the library grouped by topic, two levels, as the Topics page shows it: folders with their papers' ids and titles
  pin <id> [--off]        pin a paper (it leads the Library and the Topics page's Pinned folder); --off takes the pin off
"""

from __future__ import annotations

from .. import index as index_mod
from ..notes import routes
from ..notes.folders import folders
from .library import open_store, resolve_any


def titled(folder: dict, titles: dict[str, str]) -> dict:
    papers = []
    for paper in folder["papers"]:
        papers.append({
            "id": paper,
            "title": titles.get(paper, ""),
        })
    inner = []
    for each in folder["folders"]:
        inner.append(titled(each, titles))
    return {
        "label": folder["label"],
        "papers": papers,
        "folders": inner,
    }


def cmd_topics(args) -> dict:
    _, store = open_store()
    notes = routes.notes_for(store)
    conn = index_mod.connect(store.index_path, readonly=True)
    try:
        listed = routes.library(conn, notes, "")["papers"]
        titles = {}
        for paper in listed:
            titles[paper["id"]] = paper["title"]
        grouped = []
        for folder in folders(conn, notes.titles()):
            grouped.append(titled(folder, titles))
        pinned = []
        for paper in listed:
            if paper["pinned"]:
                pinned.append({
                    "id": paper["id"],
                    "title": paper["title"],
                })
        return {
            "pinned": pinned,
            "folders": grouped,
        }
    finally:
        conn.close()
        notes.close()


def cmd_pin(args) -> dict:
    _, store = open_store()
    paper = resolve_any(store, args.id)
    notes = routes.notes_for(store)
    try:
        notes.pin(paper, not args.off)
        return {
            "id": paper,
            "pinned": notes.pins().get(paper),
        }
    finally:
        notes.close()


def add_parser(sub) -> None:
    s = sub.add_parser("topics", help="the library grouped by topic, as the reader's Topics page shows it")
    s.set_defaults(run=cmd_topics)
    s = sub.add_parser("pin", help="pin a paper in the reader (it leads the Library); --off takes the pin off")
    s.add_argument("id")
    s.add_argument("--off", action="store_true")
    s.set_defaults(run=cmd_pin)
