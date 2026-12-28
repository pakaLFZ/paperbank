"""paperbank links: which library papers cite each other, as the Links view of the Topics page draws them, and the links a person or an agent makes.

  links list [<id>]                    every link (from cites to) with how it was found (list: the registry's reference list; text: the paper's own text, with the page; hand),
                                       the clusters, and the papers linked to none; with an id, that paper's links only
  links missing [<id>] [--limit N]     the works the library (or that paper) cites and does not hold, the most cited first; `paperbank request add <doi>... --batch NAME` then
                                       `request open --batch NAME` opens their publisher pages, and a PDF put in the library joins the map
  links add <from> <to> [--label WHY]  join two papers by hand, or put a word on a link that was found
  links remove <from> <to>             take a hand-made link away; a found one is hidden, also from later scans
  links restore <from> <to>            forget what was said about the pair: a hidden link is back
  links place <id> <x> <y>             put a paper on the map (0 0 is the middle, y runs down); links free <id> gives it back to the springs
  links apply EDIT                     many at once, all or none: {"link": [{"from", "to", "label"}], "cut": [...], "clear": [...], "place": {id: [x, y]}}, as JSON, @file or -
"""

from __future__ import annotations

from .. import index as index_mod
from ..notes import links, routes
from ..notes.folders import documents
from ..refusal import Refusal
from .envelope import read_query
from .library import open_store

AGENT = "agent"
# action: (least arguments, most arguments, an example)
ACTIONS = {
    "list": (0, 1, "paperbank links list"),
    "missing": (0, 1, "paperbank links missing --limit 50"),
    "add": (2, 2, "paperbank links add <id> <id> --label 'same method'"),
    "remove": (2, 2, "paperbank links remove <id> <id>"),
    "restore": (2, 2, "paperbank links restore <id> <id>"),
    "place": (3, 3, "paperbank links place <id> 0 120"),
    "free": (1, 1, "paperbank links free <id>"),
    "apply": (1, 1, links.EDIT_FIX),
}
PART = {"add": "link", "remove": "cut", "restore": "clear"}


def listing(conn, notes, paper: str | None) -> dict:
    shown = links.shown(conn, notes)
    titles = {doc["id"]: doc["title"] for doc in documents(conn, notes.titles())}

    def told(link: dict) -> dict:
        return {**link, "from_title": titles[link["from"]], "to_title": titles[link["to"]]}

    if paper:
        paper = links.one(conn, paper)
        return {"id": paper, "title": titles[paper],
                "cites": [told(link) for link in shown["links"] if link["from"] == paper],
                "cited_by": [told(link) for link in shown["links"] if link["to"] == paper],
                "hidden": [told(link) for link in shown["hidden"] if paper in (link["from"], link["to"])]}
    linked = {end for link in shown["links"] for end in (link["from"], link["to"])}
    return {"links": [told(link) for link in shown["links"]],
            "hidden": [told(link) for link in shown["hidden"]],
            "clusters": [{**each, "papers": [{"id": p, "title": titles[p]} for p in each["papers"]]} for each in shown["clusters"]],
            "places": shown["places"],
            "unlinked": [{"id": p, "title": title} for p, title in titles.items() if p not in linked]}


def number(text: str) -> float:
    try:
        return float(text)
    except ValueError:
        raise Refusal("bad_place", "two numbers for the place", "paperbank links place <id> 0 120", given=text) from None


def wanted(action: str, given: list[str], label: str | None) -> object:
    """The edit an action stands for."""
    if action == "place":
        return {"place": {given[0]: [number(given[1]), number(given[2])]}}
    if action == "free":
        return {"place": {given[0]: None}}
    if action == "apply":
        return read_query(given[0], links.EDIT_FIX)
    return {PART[action]: [{"from": given[0], "to": given[1], "label": label}]}


def cmd_links(args) -> dict:
    least, most, example = ACTIONS[args.action]
    if not least <= len(args.given) <= most:
        raise Refusal("bad_arguments", f"the arguments of links {args.action}", example)
    if args.label and args.action != "add":
        raise Refusal("bad_arguments", "--label only with links add", ACTIONS["add"][2])
    _, store = open_store()
    notes = routes.notes_for(store)
    conn = index_mod.connect(store.index_path, readonly=True)
    try:
        if args.action == "list":
            return listing(conn, notes, args.given[0] if args.given else None)
        if args.action == "missing":
            return {"works": links.missing(conn, args.given[0] if args.given else None, args.limit)}
        return {"undo": links.edit(conn, notes, wanted(args.action, args.given, args.label), AGENT)}
    finally:
        conn.close()
        notes.close()


def add_parser(sub) -> None:
    s = sub.add_parser("links", help="list [<id>] | missing [<id>] | add <from> <to> [--label WHY] | remove <from> <to> | restore <from> <to> | place <id> <x> <y> | free <id> | apply EDIT: which library papers cite each other (the Links view of Topics), and links of your own")
    s.add_argument("action", choices=tuple(ACTIONS))
    s.add_argument("given", nargs="*", metavar="ID | X Y | EDIT", help="from cites to; EDIT is JSON, @file or -")
    s.add_argument("--label", help="with add: a few words on why the two belong together")
    s.add_argument("--limit", type=int, default=50, help="with missing: at most this many works")
    s.set_defaults(run=cmd_links)
