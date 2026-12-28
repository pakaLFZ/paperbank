"""paperbank topics and paperbank pin: the Topics page and the pins of the reader, for agents.

  topics                  the library as the Topics page shows it: hand-made folders first (`paperbank folder`; these carry a path), then the rest grouped by topic, two levels, with their papers' ids and titles
  topics --merge NAME WORD [WORD...]   words and phrases that mean one topic: they count as one word, and every top folder about it becomes one folder NAME
  topics --unmerge NAME
  pin <id> [--off]        pin a paper (it leads the Library and the Topics page's Pinned folder); --off takes the pin off
"""

from __future__ import annotations

from .. import index as index_mod
from ..notes import routes
from ..notes.folders import folders, merges, set_merge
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
    shown = {
        "label": folder["label"],
        "papers": papers,
        "folders": inner,
    }
    if "path" in folder:
        shown["path"] = folder["path"]
    return shown


def cmd_topics(args) -> dict:
    _, store = open_store()
    notes = routes.notes_for(store)
    if args.merge:
        set_merge(notes, args.merge[0], args.merge[1:])
    if args.unmerge:
        set_merge(notes, args.unmerge, [])
    conn = index_mod.connect(store.index_path, readonly=True)
    try:
        listed = routes.library(conn, notes, "", store)["papers"]
        titles = {}
        for paper in listed:
            titles[paper["id"]] = paper["title"]
        grouped = []
        for folder in folders(conn, notes):
            grouped.append(titled(folder, titles))
        pinned = []
        for paper in listed:
            if paper["pinned"]:
                pinned.append({
                    "id": paper["id"],
                    "title": paper["title"],
                })
        return {
            "merged": merges(notes),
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
    s = sub.add_parser("topics", help="the library grouped by topic, as the reader's Topics page shows it; --merge joins words that mean one topic")
    s.add_argument("--merge", nargs="+", metavar="NAME WORD", help="a topic's name, then the words and phrases that mean it, e.g. --merge Cavity pore porous pocket void 'free volume'")
    s.add_argument("--unmerge", metavar="NAME", help="forget a merged topic")
    s.set_defaults(run=cmd_topics)
    s = sub.add_parser("pin", help="pin a paper in the reader (it leads the Library); --off takes the pin off")
    s.add_argument("id")
    s.add_argument("--off", action="store_true")
    s.set_defaults(run=cmd_pin)
