"""paperbank folder: the library's own classification, made by a person or an agent. The Topics page (map, outline, folders) shows these folders first; papers filed nowhere stay sorted automatically.

  folder list                          the hand-made folders with their papers, and the papers filed nowhere yet
  folder make PATH                     an empty folder, to be filled later
  folder file PATH <id> [<id>...]      file papers in a folder, made as needed; PATH joins levels by "/", e.g. 'Batteries/Cathodes'; a filed paper moves
  folder unfile <id> [<id>...]         back to the automatic sorting
  folder rename PATH NEW               rename or move a folder with all it holds
  folder remove PATH                   take a folder away; its papers go to the folder above, from the top back to the automatic sorting
  folder apply TREE [--replace]        file many at once: {"Batteries": {"Cathodes": ["<id>"]}, "Reviews": ["<id>"]}, as JSON, @file or -;
                                       "" inside a folder lists that folder's own papers; --replace first drops every earlier filing
"""

from __future__ import annotations

from .. import filing
from .. import index as index_mod
from ..notes import filing as shelf
from ..notes import routes
from ..notes.folders import documents
from ..refusal import Refusal
from .envelope import read_query
from .library import open_store
from .topics import titled

AGENT = "agent"
# action: (least arguments, most arguments, an example)
ACTIONS = {
    "list": (0, 0, "paperbank folder list"),
    "make": (1, 1, "paperbank folder make 'Batteries/Cathodes'"),
    "file": (2, None, filing.FILE_FIX),
    "unfile": (1, None, "paperbank folder unfile <id> [<id>...]"),
    "rename": (2, 2, "paperbank folder rename 'Batteries' 'Energy/Batteries'"),
    "remove": (1, 1, "paperbank folder remove 'Batteries'"),
    "apply": (1, 1, filing.APPLY_FIX),
}


def listing(conn, notes) -> dict:
    """The hand-made folders with ids and titles, and the papers no one has filed."""
    placed = shelf.filed(notes)
    docs = documents(conn, notes.titles())
    titles = {doc["id"]: doc["title"] for doc in docs}
    unfiled = []
    for doc in docs:
        if doc["id"] not in placed:
            unfiled.append({"id": doc["id"], "title": doc["title"], "year": doc["year"], "tags": doc["tags"]})
    return {
        "folders": [titled(folder, titles) for folder in filing.tree(placed, docs, shelf.made(notes))],
        "unfiled": unfiled,
    }


def act(action: str, given: list[str], replace: bool, conn, notes) -> dict:
    if action == "make":
        path = filing.clean_path(given[0])
        shelf.change(notes, AGENT, make={path: None})
        return {"folder": path}
    if action == "file":
        path = filing.clean_path(given[0])
        papers = shelf.resolved(conn, given[1:])
        shelf.change(notes, AGENT, dict.fromkeys(papers, path))
        return {"folder": path, "papers": papers}
    if action == "unfile":
        papers = shelf.resolved(conn, given)
        shelf.change(notes, AGENT, dict.fromkeys(papers, ""))
        return {"papers": papers}
    if action == "rename":
        return {key: value for key, value in shelf.rename(notes, given[0], given[1], AGENT).items() if key != "undo"}
    if action == "remove":
        return {key: value for key, value in shelf.remove(notes, given[0], AGENT).items() if key != "undo"}
    if action == "apply":
        wanted = filing.placements(read_query(given[0], filing.APPLY_FIX))
        papers = shelf.resolved(conn, [paper for paper, _ in wanted])
        shelf.apply(notes, list(zip(papers, [path for _, path in wanted])), AGENT, replace)
    return listing(conn, notes)


def cmd_folder(args) -> dict:
    least, most, example = ACTIONS[args.action]
    if len(args.given) < least or (most is not None and len(args.given) > most):
        raise Refusal("bad_arguments", f"the arguments of folder {args.action}", example)
    if args.replace and args.action != "apply":
        raise Refusal("bad_arguments", "--replace only with folder apply", filing.APPLY_FIX + " --replace")
    _, store = open_store()
    notes = routes.notes_for(store)
    conn = index_mod.connect(store.index_path, readonly=True)
    try:
        return act(args.action, args.given, args.replace, conn, notes)
    finally:
        conn.close()
        notes.close()


def add_parser(sub) -> None:
    s = sub.add_parser("folder", help="list | make PATH | file PATH <id>... | unfile <id>... | rename PATH NEW | remove PATH | apply TREE [--replace]: your own topic folders, shown first on the Topics page; papers filed nowhere stay sorted automatically")
    s.add_argument("action", choices=tuple(ACTIONS))
    s.add_argument("given", nargs="*", metavar="PATH | ID | TREE", help="levels of a PATH are joined by '/', e.g. 'Batteries/Cathodes'; TREE is JSON, @file or -")
    s.add_argument("--replace", action="store_true", help="with apply: drop every earlier filing first")
    s.set_defaults(run=cmd_folder)
