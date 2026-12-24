"""Hand-made topic folders: where a person or an agent filed each paper, as a tree of the shape topics.py makes. Values in, values out.

A folder is named by its path, its levels joined by "/" ("Batteries/Cathodes"), as deep as wanted. It exists while a paper
is filed in it or below it. Two spellings that differ only in case are one folder, shown as it was first spelled.
"""

from __future__ import annotations

import hashlib

from .refusal import Refusal
from .topics import ordered

SEPARATOR = "/"
FILE_FIX = "paperbank folder file 'Batteries/Cathodes' <id> [<id>...]"
APPLY_FIX = "paperbank folder apply '{\"Batteries\": {\"Cathodes\": [\"<id>\"]}, \"Reviews\": [\"<id>\"]}'"


def clean_path(text: object, fix: str = FILE_FIX) -> str:
    """The path with its spaces tidied; a path with an empty level is refused."""
    levels = [" ".join(level.split()) for level in str(text or "").split(SEPARATOR)]
    if not all(levels):
        raise Refusal("bad_folder", "a folder path whose levels all have a name, joined by '/'", fix, given=str(text or ""))
    return SEPARATOR.join(levels)


def folder_key(path: str) -> str:
    """The folder's key in the reader's address and memory: the same for every spelling, and plain ASCII in any script."""
    return "filed-" + hashlib.sha256(path.casefold().encode()).hexdigest()[:12]


def within(path: str, folder: str) -> bool:
    """True when `path` is this folder or lies below it."""
    return (path.casefold() + SEPARATOR).startswith(folder.casefold() + SEPARATOR)


def moved(path: str, folder: str, to: str) -> str:
    """`path`, which lies within `folder`, after that folder became `to`."""
    below = path.split(SEPARATOR)[len(folder.split(SEPARATOR)):]
    return SEPARATOR.join([to, *below])


def tree(filed: dict[str, str], docs: list[dict]) -> list[dict]:
    """filed: {paper id: path}, in the order the folders were made; docs as topics.folders takes them -> [{key, label, path, papers, folders}]. A filed paper that is not in docs is left out, and so is a folder left empty by that."""
    at = {doc["id"]: i for i, doc in enumerate(docs)}
    tops: list[dict] = []
    known: dict[str, dict] = {}
    members: dict[str, list[int]] = {}
    for paper, path in filed.items():
        if paper not in at:
            continue
        siblings, here = tops, ""
        for level in path.split(SEPARATOR):
            here = here + SEPARATOR + level if here else level
            key = folder_key(here)
            if key not in known:
                known[key] = {"key": key, "label": level, "path": here, "papers": [], "folders": []}
                siblings.append(known[key])
            here, siblings = known[key]["path"], known[key]["folders"]
        members.setdefault(key, []).append(at[paper])
    for key, group in members.items():
        known[key]["papers"] = ordered(group, docs)
    return tops


def paths(folders: list[dict]) -> list[str]:
    """Every folder's path, each before the folders inside it."""
    out = []
    for folder in folders:
        out.append(folder["path"])
        out.extend(paths(folder["folders"]))
    return out


def placements(wanted: object, above: str = "") -> list[tuple[str, str]]:
    """{"Batteries": {"Cathodes": [ids], "": [ids of Batteries itself]}, "Reviews": [ids]} -> [(id, path)]; any other shape is refused."""
    if not isinstance(wanted, dict):
        raise Refusal("bad_tree", "an object of folder names, each holding a list of paper ids or an object of folders", APPLY_FIX, given=above)
    out = []
    for name, inside in wanted.items():
        if name == "" and above and isinstance(inside, list):
            path = above
        else:
            path = clean_path(above + SEPARATOR + name if above else name, APPLY_FIX)
        if not isinstance(inside, list):
            out.extend(placements(inside, path))
            continue
        for paper in inside:
            if not isinstance(paper, str):
                raise Refusal("bad_tree", "paper ids as strings", APPLY_FIX, given=path)
            out.append((paper, path))
    return out
