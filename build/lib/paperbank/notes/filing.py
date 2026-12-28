"""The hand-made topic folders in notes.db (`folders`, and `filed`: one row per filed paper), and their HTTP side for the reader.

  GET    /api/folders?paper=<id>   {folders: [path], folder}: every hand-made folder, and the one this paper is filed in
  POST   /api/folders              an edit {file?: {id: path, or "" for the automatic sorting}, make?: {path: number or null}, drop?: [path]}
  PATCH  /api/folders              {folder, to}: rename or move a folder with all it holds
  DELETE /api/folders?folder=<path>  take a folder away; its papers go to the folder above, from the top back to the automatic sorting

Every write is all or nothing, answers with `undo` (the edit to POST to take it back) and adds one "folders" event, so an
open Topics page follows what an agent files. A folder lasts, empty or not, until it is removed.
"""

from __future__ import annotations

from .. import filing
from ..identity import resolve_prefix
from ..refusal import Refusal
from ..store import now
from .db import READER, Notes

LIST_FIX = "paperbank folder list"
EDIT_FIX = 'POST /api/folders {"file": {"<id>": "Batteries"}, "make": {"Reviews": null}, "drop": []}'


def filed(notes: Notes) -> dict[str, str]:
    """{paper id: folder path}, in the order the papers were first filed."""
    out = {}
    for row in notes.conn.execute("SELECT paper, folder FROM filed ORDER BY rowid"):
        out[row["paper"]] = row["folder"]
    return out


def made(notes: Notes) -> list[tuple[int, str]]:
    """(number, path) of every folder, in the order they were made."""
    return [(row["number"], row["path"]) for row in notes.conn.execute("SELECT number, path FROM folders ORDER BY number")]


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


def drop_folder(notes: Notes, path: str) -> tuple[str, int] | None:
    """Forget one folder's row; its path and number, or None when it had none."""
    row = notes.conn.execute("SELECT number, path FROM folders WHERE key = ?", (path.casefold(),)).fetchone()
    if row:
        notes.conn.execute("DELETE FROM folders WHERE number = ?", (row["number"],))
    return (row["path"], row["number"]) if row else None


def make_folder(notes: Notes, path: str, number: int | None) -> list[str]:
    """Make a folder and those above it, under `number` when that is free; the paths that are new."""
    new = []
    for here in filing.levels(path):
        if notes.conn.execute("SELECT 1 FROM folders WHERE key = ?", (here.casefold(),)).fetchone():
            continue
        free = number if here == path else None
        if free is not None and notes.conn.execute("SELECT 1 FROM folders WHERE number = ?", (free,)).fetchone():
            free = None
        notes.conn.execute("INSERT INTO folders(number, key, path) VALUES (?, ?, ?)", (free, here.casefold(), here))
        new.append(here)
    return new


def change(notes: Notes, author: str, file: dict[str, str] | None = None, make: dict[str, int | None] | None = None,
           drop: list[str] | None = None) -> dict:
    """One edit: folders dropped, then made, then papers filed (a path) or unfiled (""). Returns the edit that takes it back."""
    file = file or {}
    with notes.conn:
        before = filed(notes)
        dropped = dict(filter(None, [drop_folder(notes, path) for path in drop or []]))
        new = []
        for path, number in (make or {}).items():
            new += make_folder(notes, path, number)
        for paper, path in file.items():
            if path:
                new += make_folder(notes, path, None)
                notes.conn.execute("INSERT INTO filed(paper, folder, at) VALUES (?, ?, ?) ON CONFLICT(paper) "
                                   "DO UPDATE SET folder = excluded.folder, at = excluded.at", (paper, path, now()))
            else:
                notes.conn.execute("DELETE FROM filed WHERE paper = ?", (paper,))
        notes._event("folders", "", author)
    return {"file": {paper: before.get(paper, "") for paper in file}, "make": dropped, "drop": new}


def apply(notes: Notes, placed: list[tuple[str, str]], author: str, replace: bool = False) -> dict:
    """File many (paper id, path) at once. replace: every other filing and folder is dropped."""
    file: dict[str, str] = {}
    for paper, path in placed:
        if file.setdefault(paper, path).casefold() != path.casefold():
            raise Refusal("filed_twice", "one folder for each paper", filing.APPLY_FIX, given=paper, folders=[file[paper], path])
    if not replace:
        return change(notes, author, file)
    return change(notes, author, {**dict.fromkeys(filed(notes), ""), **file}, drop=[path for _, path in made(notes)])


def held(notes: Notes, folder: object) -> tuple[str, dict[str, str], dict[str, int]]:
    """The folder's clean path, the papers filed in it or below it, and the folders there with their numbers; a folder nobody made is refused."""
    path = filing.clean_path(folder, LIST_FIX)
    papers = {paper: at for paper, at in filed(notes).items() if filing.within(at, path)}
    folders = {at: number for number, at in made(notes) if filing.within(at, path)}
    if not papers and not folders:
        raise Refusal("unknown_folder", "the path of a hand-made folder (automatic folders cannot be renamed or removed here)", LIST_FIX, given=path)
    return path, papers, folders


def rename(notes: Notes, folder: object, to: object, author: str) -> dict:
    """Each folder keeps its number, so the reader sees the same folder under a new name."""
    path, papers, folders = held(notes, folder)
    target = filing.clean_path(to, "paperbank folder rename 'Batteries' 'Energy/Batteries'")
    undo = change(notes, author, {paper: filing.moved(at, path, target) for paper, at in papers.items()},
                  {filing.moved(at, path, target): number for at, number in folders.items()}, list(folders))
    return {"folder": target, "papers": len(papers), "undo": undo}


def remove(notes: Notes, folder: object, author: str) -> dict:
    """Take a folder and those in it away. Its papers go to the folder above; a top folder's go back to the automatic sorting."""
    path, papers, folders = held(notes, folder)
    above = filing.SEPARATOR.join(path.split(filing.SEPARATOR)[:-1])
    undo = change(notes, author, dict.fromkeys(papers, above), drop=list(folders))
    return {"folder": path, "papers": len(papers), "now_in": above or None, "undo": undo}


def edit(conn, notes: Notes, body: dict) -> dict:
    """The reader's POST, checked before anything is written."""
    file, make, drop = body.get("file", {}), body.get("make", {}), body.get("drop", [])
    if not (isinstance(file, dict) and isinstance(make, dict) and isinstance(drop, list)):
        raise Refusal("bad_edit", "file and make as objects, drop as a list", EDIT_FIX)
    if not all(number is None or type(number) is int for number in make.values()):
        raise Refusal("bad_edit", "a folder number or null for each path in make", EDIT_FIX)
    papers = resolved(conn, list(file))
    placed = {paper: filing.clean_path(path, EDIT_FIX) if path else "" for paper, path in zip(papers, file.values())}
    return change(notes, READER, placed, {filing.clean_path(path, EDIT_FIX): number for path, number in make.items()},
                  [filing.clean_path(path, EDIT_FIX) for path in drop])


def route(handler, method: str, args: dict, body: dict, conn, notes: Notes) -> bool:
    """/api/folders, in the reader's own name."""
    if method == "GET":
        placed = filed(notes)
        docs = [{"id": paper} for paper in sortable(conn)]
        paper = resolve_prefix(args["paper"], [doc["id"] for doc in docs]) if args.get("paper") else None
        handler.json({"folders": filing.paths(filing.tree(placed, docs, made(notes))), "folder": placed.get(paper)})
    elif method == "POST":
        handler.json({"undo": edit(conn, notes, body)})
    elif method == "PATCH":
        handler.json(rename(notes, body.get("folder"), body.get("to"), READER))
    elif method == "DELETE":
        handler.json(remove(notes, args.get("folder"), READER))
    else:
        return False
    return True
