"""Copy papers between two libraries whole, so nothing is ingested or analysed again (the desktop app's Cloud / Local
copy, and `paperbank export` / `paperbank import`).

A bundle is an uncompressed tar:
  papers/<sha256>/...       every file of the paper's library folder (paper.pdf, record.json, pages.txt, analysis.json ...)
  notes.json                {"notes", "messages", "titles", "pins", "filed", "reading"}: the rows of these papers in notes.db
  shots/<note id>.png       the pictures of area notes
  files/<sha256>/<name>     files attached to those notes' comments and replies

Importing keeps identity: a paper whose PDF bytes do not hash to its folder's name is refused, a paper already in the
library (or in review/) is left as it is, and notes, replies and the rest merge by their ids, so a bundle imported twice
changes nothing the second time. Nothing in the receiving library is overwritten or deleted.
"""

from __future__ import annotations

import hashlib
import io
import json
import re
import tarfile

from . import index as index_mod
from .refusal import Refusal
from .store import Store, read_json

PAPER = re.compile(r"[0-9a-f]{64}")
ATTACHED = re.compile(r"/files/([0-9a-f]{64})/([^)\s\"'<>]+)")
TABLES = {"notes": "paper", "titles": "paper", "pins": "paper", "filed": "paper", "reading": "paper"}


def add_bytes(tar: tarfile.TarFile, name: str, data: bytes) -> None:
    info = tarfile.TarInfo(name)
    info.size = len(data)
    tar.addfile(info, io.BytesIO(data))


def rows(notes, table: str, column: str, values: list[str]) -> list[dict]:
    if not values:
        return []
    marks = ",".join("?" * len(values))
    return [dict(r) for r in notes.conn.execute(f"SELECT * FROM {table} WHERE {column} IN ({marks})", values)]


def export_bundle(store: Store, notes, papers: list[str], files_root) -> bytes:
    """The bundle of these library papers and everything the reader holds about them."""
    out = io.BytesIO()
    with tarfile.open(fileobj=out, mode="w") as tar:
        for paper in papers:
            folder = store.paper_dir(paper)
            if not (folder / "paper.pdf").is_file():
                raise Refusal("not_in_library", f"{paper} in the library", "paperbank filter --query '{}' --json id,title")
            for path in sorted(p for p in folder.rglob("*") if p.is_file()):
                add_bytes(tar, f"papers/{paper}/{path.relative_to(folder).as_posix()}", path.read_bytes())
        held = {table: rows(notes, table, column, papers) for table, column in TABLES.items()}
        held["messages"] = rows(notes, "messages", "note", [n["id"] for n in held["notes"]])
        add_bytes(tar, "notes.json", json.dumps(held, ensure_ascii=False).encode())
        for note in held["notes"]:
            shot = notes.shot_path(note["id"])
            if note["shot"] and shot.is_file():
                add_bytes(tar, f"shots/{note['id']}.png", shot.read_bytes())
        texts = [n["body"] for n in held["notes"]] + [m["body"] for m in held["messages"]]
        for digest, name in {m for text in texts for m in ATTACHED.findall(text)}:
            path = files_root / digest / name
            if path.is_file():
                add_bytes(tar, f"files/{digest}/{name}", path.read_bytes())
    return out.getvalue()


def members(data: bytes) -> dict[str, bytes]:
    """The bundle's files by name; a link, a device, an absolute name or a '..' is refused."""
    found = {}
    try:
        with tarfile.open(fileobj=io.BytesIO(data), mode="r:") as tar:
            for info in tar:
                if info.isdir():
                    continue
                parts = info.name.split("/")
                if not info.isfile() or info.name.startswith("/") or ".." in parts or "\\" in info.name:
                    raise Refusal("bad_bundle", f"plain files under relative names (found {info.name})", "paperbank export <id> --out bundle.tar")
                found[info.name] = tar.extractfile(info).read()
    except tarfile.TarError as error:
        raise Refusal("bad_bundle", f"a tar made by paperbank export ({error})", "paperbank export <id> --out bundle.tar") from None
    return found


def file_paper(store: Store, paper: str, files: dict[str, bytes]) -> bool:
    """Put one paper's folder into the library unless it is there already; True when it was added."""
    if store.locate(paper) is not None:
        return False
    if hashlib.sha256(files.get("paper.pdf", b"")).hexdigest() != paper:
        raise Refusal("bad_bundle", f"paper {paper[:12]}'s PDF hashing to its id", "export the paper again from its library")
    staging = store.staging(paper)
    for name, data in files.items():
        target = staging / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
    store.commit_folder(staging, store.paper_dir(paper))
    record = read_json(store.paper_dir(paper) / "record.json") or {}
    if record.get("by_name"):
        store.link_by_name(record["by_name"], paper)
    store.event(store.paper_dir(paper), "imported")
    return True


def merge_notes(notes, held: dict, author: str) -> dict:
    """Add the notes, replies, titles, pins, topic folders and reading positions this library lacks; keep every row it has."""
    counts = {}
    with notes.conn:
        for table in ("notes", "messages", "titles", "pins", "filed", "reading"):
            added = 0
            for row in held.get(table) or []:
                columns = ",".join(row)
                marks = ",".join("?" * len(row))
                cursor = notes.conn.execute(f"INSERT OR IGNORE INTO {table} ({columns}) VALUES ({marks})", list(row.values()))
                added += cursor.rowcount
                if table == "notes" and cursor.rowcount:
                    notes._reindex(row["id"])
                    notes._event("note", row["id"], author)
            counts[table] = added
    return counts


def import_bundle(store: Store, notes, files_root, data: bytes, author: str = "import") -> dict:
    found = members(data)
    papers: dict[str, dict[str, bytes]] = {}
    for name, body in found.items():
        parts = name.split("/", 2)
        if parts[0] == "papers" and len(parts) == 3 and PAPER.fullmatch(parts[1]):
            papers.setdefault(parts[1], {})[parts[2]] = body
    added, kept = [], []
    with store.lock():
        conn = index_mod.connect(store.index_path)
        try:
            for paper, files in papers.items():
                if file_paper(store, paper, files):
                    with index_mod.filing(store, conn):
                        index_mod.upsert(conn, store.paper_dir(paper))
                    added.append(paper)
                else:
                    kept.append(paper)
        finally:
            conn.close()
    for name, body in found.items():
        parts = name.split("/")
        if parts[0] == "shots" and len(parts) == 2 and not notes.shot_path(parts[1][:-4]).exists():
            notes.shot_path(parts[1][:-4]).write_bytes(body)
        if parts[0] == "files" and len(parts) == 3 and PAPER.fullmatch(parts[1]) and not (files_root / parts[1] / parts[2]).exists():
            (files_root / parts[1]).mkdir(parents=True, exist_ok=True)
            (files_root / parts[1] / parts[2]).write_bytes(body)
    merged = merge_notes(notes, json.loads(found.get("notes.json", b"{}")), author)
    return {"added": added, "already_here": kept, "notes_added": merged.get("notes", 0), "replies_added": merged.get("messages", 0)}
