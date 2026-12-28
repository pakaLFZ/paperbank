"""Hand-made topic folders: where a person or an agent filed each paper, as a tree of the shape topics.py makes. Values in, values out.

A folder is named by its path, its levels joined by "/" ("Batteries/Cathodes"), as deep as wanted. Two spellings that differ only in case are one folder, shown as it was first spelled.
"""

from __future__ import annotations

import hashlib
from collections.abc import Iterable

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
    """The key of a folder that has no number of its own (a paper copied here from another library named it): the same for every spelling, and plain ASCII in any script."""
    return "filed-" + hashlib.sha256(path.casefold().encode()).hexdigest()[:12]


def within(path: str, folder: str) -> bool:
    """True when `path` is this folder or lies below it."""
    return (path.casefold() + SEPARATOR).startswith(folder.casefold() + SEPARATOR)


def moved(path: str, folder: str, to: str) -> str:
    """`path`, which lies within `folder`, after that folder became `to`."""
    below = path.split(SEPARATOR)[len(folder.split(SEPARATOR)):]
    return SEPARATOR.join([to, *below])


def levels(path: str) -> list[str]:
    """The path of every folder on the way down, itself last: A/B/C -> A, A/B, A/B/C."""
    names = path.split(SEPARATOR)
    return [SEPARATOR.join(names[:i + 1]) for i in range(len(names))]


def tree(filed: dict[str, str], docs: list[dict], made: Iterable[tuple[int, str]] = ()) -> list[dict]:
    """filed: {paper id: path}; docs as topics.folders takes them; made: (number, path) of every folder, in their order, empty ones too -> [{key, label, path, papers, folders}]. The number is the folder's key, so a renamed or moved folder keeps it. A filed paper that is not in docs is left out."""
    at = {doc["id"]: i for i, doc in enumerate(docs)}
    numbers = {path.casefold(): number for number, path in made}
    tops: list[dict] = []
    known: dict[str, dict] = {}

    def folder(path: str) -> dict:
        siblings = tops
        for here in levels(path):
            same = here.casefold()
            if same not in known:
                key = f"filed-{numbers[same]}" if same in numbers else folder_key(here)
                known[same] = {"key": key, "label": here.split(SEPARATOR)[-1], "path": here, "papers": [], "folders": []}
                siblings.append(known[same])
            siblings = known[same]["folders"]
        return known[same]

    for _, path in made:
        folder(path)
    members: dict[str, list[int]] = {}
    for paper, path in filed.items():
        if paper in at:
            members.setdefault(folder(path)["path"], []).append(at[paper])
    for path, group in members.items():
        folder(path)["papers"] = ordered(group, docs)
    return tops


def told_apart(automatic: list[dict], own: list[dict]) -> list[dict]:
    """The automatic folders, one that has the name of a hand-made top folder saying which it is."""
    taken = {folder["label"].casefold() for folder in own}
    out = []
    for folder in automatic:
        same = folder["label"].casefold() in taken
        out.append({**folder, "label": folder["label"] + " (automatic)"} if same else folder)
    return out


def without(folders: list[dict], papers: Iterable[str]) -> list[dict]:
    """The folders less these papers, and less every folder that leaves empty."""
    gone = set(papers)
    out = []
    for each in folders:
        left = {**each, "papers": [paper for paper in each["papers"] if paper not in gone], "folders": without(each["folders"], gone)}
        if left["papers"] or left["folders"]:
            out.append(left)
    return out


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
