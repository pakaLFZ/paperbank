"""The hand-made topic folders in notes.db (`filed`: one row per filed paper), and their HTTP side for the reader.

  GET    /api/folders?paper=<id>   {folders: [path], folder}: every hand-made folder, and the one this paper is filed in
  POST   /api/folders              {folder, papers: [id]}: file the papers there; folder "" gives them back to the automatic sorting
  PATCH  /api/folders              {folder, to}: rename or move a folder with all it holds; {folder, key, papers}
  DELETE /api/folders?folder=<path>  take a folder away; its papers go back to the automatic sorting

Every write adds one "folders" event, so an open Topics page follows what an agent files.
"""

from __future__ import annotations

from .. import filing
from ..identity import resolve_prefix
from ..refusal import Refusal
from ..store import now
from .db import READER, Notes

LIST_FIX = "paperbank folder list"


def filed(notes: Notes) -> dict[str, str]:
    """{paper id: folder path}, in the order the papers were first filed."""
    out = {}
    for row in notes.conn.execute("SELECT paper, folder FROM filed ORDER BY rowid"):
        out[row["paper"]] = row["folder"]
    return out


def sortable(conn) -> list[str]:
    """The papers a folder can hold: those the Topics page shows."""
    return [row[0] for row in conn.execute("SELECT id FROM papers WHERE kind != 'supporting-information' OR kind IS NULL")]


def resolved(conn, given: list[str]) -> list[str]:
    """Full ids for prefixes; a supplement is refused, since it goes where its article goes."""
    every = [row[0] for row in conn.execute("SELECT id FROM papers")]
    allowed = set(sortable(conn))
    out = []
    for each in given:
        paper = resolve_prefix(str(each), every)
        if paper not in allowed:
            raise Refusal("supplement", "a paper, not Supporting Information (Topics shows no supplements)",
                          f"paperbank show {paper[:12]}", given=paper)
        out.append(paper)
    return out


def file_papers(notes: Notes, placed: list[tuple[str, str]], author: str, replace: bool = False) -> None:
    """File each (paper id, path); a paper already filed moves. replace: every other filing is dropped first."""
    seen: dict[str, str] = {}
    for paper, path in placed:
        if seen.setdefault(paper, path).casefold() != path.casefold():
            raise Refusal("filed_twice", "one folder for each paper", filing.APPLY_FIX, given=paper, folders=[seen[paper], path])
    stamp = now()
    with notes.conn:
        if replace:
            notes.conn.execute("DELETE FROM filed")
        for paper, path in seen.items():
            notes.conn.execute("INSERT INTO filed(paper, folder, at) VALUES (?, ?, ?) ON CONFLICT(paper) "
                               "DO UPDATE SET folder = excluded.folder, at = excluded.at", (paper, path, stamp))
        notes._event("folders", "", author)


def unfile(notes: Notes, papers: list[str], author: str) -> None:
    with notes.conn:
        for paper in papers:
            notes.conn.execute("DELETE FROM filed WHERE paper = ?", (paper,))
        notes._event("folders", "", author)


def held(notes: Notes, folder: object) -> tuple[str, dict[str, str]]:
    """The folder's clean path and what is filed in it or below it; a folder nobody made is refused."""
    path = filing.clean_path(folder, LIST_FIX)
    inside = {paper: at for paper, at in filed(notes).items() if filing.within(at, path)}
    if not inside:
        raise Refusal("unknown_folder", "the path of a hand-made folder (automatic folders cannot be renamed or removed)", LIST_FIX, given=path)
    return path, inside


def rename(notes: Notes, folder: object, to: object, author: str) -> dict:
    path, inside = held(notes, folder)
    target = filing.clean_path(to, "paperbank folder rename 'Batteries' 'Energy/Batteries'")
    file_papers(notes, [(paper, filing.moved(at, path, target)) for paper, at in inside.items()], author)
    return {"folder": target, "key": filing.folder_key(target), "papers": len(inside)}


def remove(notes: Notes, folder: object, author: str) -> dict:
    path, inside = held(notes, folder)
    unfile(notes, list(inside), author)
    return {"folder": path, "papers": len(inside)}


def route(handler, method: str, args: dict, body: dict, conn, notes: Notes) -> bool:
    """/api/folders, in the reader's own name."""
    if method == "GET":
        placed = filed(notes)
        docs = [{"id": paper} for paper in sortable(conn)]
        paper = resolve_prefix(args["paper"], [doc["id"] for doc in docs]) if args.get("paper") else None
        handler.json({"folders": filing.paths(filing.tree(placed, docs)), "folder": placed.get(paper)})
    elif method == "POST":
        if not isinstance(body.get("papers"), list):
            raise Refusal("no_papers", "papers: a list of paper ids", 'POST /api/folders {"folder": "Batteries", "papers": ["<id>"]}')
        papers = resolved(conn, body["papers"])
        if body.get("folder"):
            path = filing.clean_path(body["folder"])
            file_papers(notes, [(paper, path) for paper in papers], READER)
        else:
            unfile(notes, papers, READER)
        handler.json({"folder": body.get("folder") or None, "papers": papers})
    elif method == "PATCH":
        handler.json(rename(notes, body.get("folder"), body.get("to"), READER))
    elif method == "DELETE":
        handler.json(remove(notes, args.get("folder"), READER))
    else:
        return False
    return True
