"""The Links map: which library papers cite each other, what a person or an agent said about it (`links` and `places` in notes.db), and its HTTP side for the reader.

  GET  /api/links   {links: [{from, to, by: list | text | hand, page, label}], hidden: [the same], clusters: [{key, label, papers}], places: {id: [x, y]}}
  GET  /api/links/missing?paper=<id>&limit=100   {works: [{doi, title, author, year, container, cited_by: [id]}]}: what the library (or that
                    paper) cites and the library does not hold, the most cited first
  POST /api/links   an edit; every part may be left out:
                    {link:  [{from, to, label?}]   join two papers, or put a word on a found link
                     cut:   [{from, to}]           take a hand-made link away, hide a found one
                     clear: [{from, to}]           forget what was said about a pair: a hidden link is back
                     hide:  [{from, to}]           hide a pair, found or not (what an undo needs)
                     place: {id: [x, y] or null}}  put a paper on the map, or give it back to the springs

Every edit is all or nothing, answers with `undo` (the edit that takes it back) and adds one "links" event, so an open map
follows what an agent does. `from` cites `to`.
"""

from __future__ import annotations

import hashlib
import json
import math

from .. import citescan, clusters, linking, topics
from ..identity import resolve_prefix
from ..refusal import Refusal
from ..store import now
from .db import READER, Notes
from .filing import resolved, sortable
from .folders import documents, merges

EDIT_FIX = """paperbank links apply '{"link": [{"from": "<id>", "to": "<id>", "label": "same method"}], "cut": [], "clear": [], "place": {"<id>": [0, 120]}}'"""
LEAST_CLUSTER = 4
FARTHEST = 100_000
MOST_MISSING = 1000
PARTS = ("link", "cut", "clear", "hide", "place")
KEPT: dict[str, list[dict]] = {}


def said(notes: Notes) -> list[dict]:
    """Every word on a pair, in the order it was given."""
    out = []
    for row in notes.conn.execute("SELECT * FROM links ORDER BY rowid"):
        out.append({"from": row["citing"], "to": row["cited"], "shown": bool(row["shown"]), "label": row["label"], "author": row["author"]})
    return out


def places(notes: Notes) -> dict[str, list[float]]:
    return {row["paper"]: [row["x"], row["y"]] for row in notes.conn.execute("SELECT paper, x, y FROM places")}


def grouped(conn, notes: Notes, links: list[dict]) -> list[dict]:
    """The clusters of the links, named as topic folders are; kept until a link, a paper's words or a merged topic changes."""
    docs, merged = documents(conn, notes.titles()), merges(notes)
    pairs = [(link["from"], link["to"]) for link in links]
    key = hashlib.sha256(json.dumps([pairs, docs, merged], sort_keys=True).encode()).hexdigest()
    if key not in KEPT:
        found = [group for group in clusters.groups(pairs) if len(group) >= LEAST_CLUSTER]
        names = topics.names(found, docs, merged)
        KEPT.clear()
        KEPT[key] = [{"key": f"cluster-{n}", "label": name, "papers": group} for n, (name, group) in enumerate(zip(names, found), start=1)]
    return KEPT[key]


def shown(conn, notes: Notes) -> dict:
    """The whole map."""
    known = set(sortable(conn))
    links, hidden = linking.joined(*citescan.found(conn), said(notes), known)
    return {"links": links, "hidden": hidden, "clusters": grouped(conn, notes, links),
            "places": {paper: at for paper, at in places(notes).items() if paper in known}}


def pairs(conn, given: object, part: str) -> list[tuple[str, str, str]]:
    """(from, to, label) with full ids, for one list of an edit."""
    if not isinstance(given, list) or not all(isinstance(each, dict) and each.get("from") and each.get("to") for each in given):
        raise Refusal("bad_edit", f"{part} as a list of {{\"from\": <id>, \"to\": <id>}}", EDIT_FIX)
    out = []
    for each in given:
        citing, cited = resolved(conn, [each["from"], each["to"]])
        if citing == cited:
            raise Refusal("same_paper", "two different papers to link", "paperbank links add <id> <other id>", given=citing)
        out.append((citing, cited, " ".join(str(each.get("label") or "").split())))
    return out


def spots(conn, given: object) -> dict[str, tuple[float, float] | None]:
    if not isinstance(given, dict):
        raise Refusal("bad_edit", "place as an object {id: [x, y] or null}", EDIT_FIX)
    out = {}
    for paper, at in zip(resolved(conn, list(given)), given.values()):
        if at is None:
            out[paper] = None
            continue
        if not (isinstance(at, (list, tuple)) and len(at) == 2 and all(isinstance(v, (int, float)) and math.isfinite(v) and abs(v) <= FARTHEST for v in at)):
            raise Refusal("bad_place", f"two numbers from -{FARTHEST} to {FARTHEST} (the middle of the map is 0, 0)", "paperbank links place <id> 0 120", given=str(at))
        out[paper] = (float(at[0]), float(at[1]))
    return out


def edit(conn, notes: Notes, body: object, author: str) -> dict:
    """One edit, checked whole before anything is written; returns the edit that takes it back."""
    if not isinstance(body, dict) or not body or set(body) - set(PARTS):
        raise Refusal("bad_edit", f"an object with any of {', '.join(PARTS)}", EDIT_FIX)
    wanted = {part: pairs(conn, body.get(part, []), part) for part in PARTS[:-1]}
    placed = spots(conn, body.get("place", {}))
    listed, text = citescan.found(conn)
    states: dict[tuple[str, str], tuple[bool, str] | None] = {}
    for citing, cited, label in wanted["link"]:
        states[citing, cited] = (True, label)
    for citing, cited, _ in wanted["cut"]:
        pair = (citing, cited)
        states[pair] = (False, "") if pair in listed or pair in text else None
    for citing, cited, _ in wanted["clear"]:
        states[citing, cited] = None
    for citing, cited, _ in wanted["hide"]:
        states[citing, cited] = (False, "")
    return write(notes, author, states, placed)


def write(notes: Notes, author: str, states: dict[tuple[str, str], tuple[bool, str] | None], placed: dict[str, tuple[float, float] | None]) -> dict:
    """states: for each pair (shown, label), or None for nothing said. Returns the undo."""
    before = {(each["from"], each["to"]): each for each in said(notes)}
    stood = places(notes)
    undo: dict = {"link": [], "clear": [], "hide": [], "place": {paper: stood.get(paper) for paper in placed}}
    with notes.conn:
        for pair, state in states.items():
            was = before.get(pair)
            back = {"from": pair[0], "to": pair[1]}
            if not was:
                undo["clear"].append(back)
            elif was["shown"]:
                undo["link"].append({**back, "label": was["label"]})
            else:
                undo["hide"].append(back)
            if state is None:
                notes.conn.execute("DELETE FROM links WHERE citing = ? AND cited = ?", pair)
            else:
                notes.conn.execute("INSERT INTO links VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(citing, cited) DO UPDATE SET shown = excluded.shown, "
                                   "label = excluded.label, author = excluded.author, at = excluded.at", (*pair, *state, author, now()))
        for paper, at in placed.items():
            notes.conn.execute("DELETE FROM places WHERE paper = ?", (paper,))
            if at:
                notes.conn.execute("INSERT INTO places VALUES (?, ?, ?)", (paper, *at))
        notes._event("links", "", author)
    return {part: value for part, value in undo.items() if value}


def one(conn, given: str) -> str:
    return resolve_prefix(given, sortable(conn))


def missing(conn, paper: str | None, limit: int) -> list[dict]:
    """Works to add to the library: their DOIs lead to the publishers' pages."""
    return citescan.missing(conn, one(conn, paper) if paper else None)[:max(1, min(limit, MOST_MISSING))]


def route(handler, method: str, path: str, args: dict, body: dict, conn, notes: Notes) -> bool:
    """/api/links, in the reader's own name."""
    if method == "GET" and path == "/api/links/missing":
        handler.json({"works": missing(conn, args.get("paper"), int(args.get("limit") or 100))})
    elif path != "/api/links":
        return False
    elif method == "GET":
        handler.json(shown(conn, notes))
    elif method == "POST":
        handler.json({"undo": edit(conn, notes, body, READER)})
    else:
        return False
    return True
