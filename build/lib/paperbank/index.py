"""index.db: a disposable SQLite view of the library folders, refreshed by file digest."""

from __future__ import annotations

import hashlib
import json
import sqlite3
from contextlib import contextmanager
from pathlib import Path

from . import citescan
from . import csl as csl_mod
from . import pages as pages_mod
from .csl import year
from .notes.db import Notes
from .store import Store, read_json

SCHEMA = """
CREATE TABLE IF NOT EXISTS papers (
  id TEXT PRIMARY KEY, kind TEXT, parent TEXT, title TEXT, authors TEXT, year INTEGER,
  container TEXT, container_short TEXT, doi TEXT, type TEXT, citation_key TEXT, study_type TEXT,
  analysed INTEGER, total_pages INTEGER, by_name TEXT, record TEXT);
CREATE INDEX IF NOT EXISTS papers_doi ON papers(doi);
CREATE VIRTUAL TABLE IF NOT EXISTS papers_fts USING fts5(id UNINDEXED, title, authors, abstract,
  tokenize='porter unicode61');
CREATE VIRTUAL TABLE IF NOT EXISTS pages_fts USING fts5(id UNINDEXED, page UNINDEXED, text,
  tokenize='porter unicode61');
CREATE VIRTUAL TABLE IF NOT EXISTS pages_tri USING fts5(id UNINDEXED, page UNINDEXED, text, tokenize='trigram');
CREATE TABLE IF NOT EXISTS tags (id TEXT, tag TEXT, source TEXT);
CREATE INDEX IF NOT EXISTS tags_id ON tags(id);
CREATE TABLE IF NOT EXISTS claims (id TEXT, n INTEGER, kind TEXT, strength TEXT, text TEXT, page INTEGER);
CREATE VIRTUAL TABLE IF NOT EXISTS claims_fts USING fts5(id UNINDEXED, n UNINDEXED, text,
  tokenize='porter unicode61');
CREATE TABLE IF NOT EXISTS measurements (id TEXT, quantity TEXT, value TEXT, unit TEXT, material TEXT,
  conditions TEXT, page INTEGER);
CREATE TABLE IF NOT EXISTS refs (id TEXT, doi TEXT);
CREATE INDEX IF NOT EXISTS refs_doi ON refs(doi);
CREATE TABLE IF NOT EXISTS files (id TEXT PRIMARY KEY, digest TEXT);
""" + citescan.SCHEMA
TABLES = ("papers", "papers_fts", "pages_fts", "pages_tri", "tags", "claims", "claims_fts", "measurements",
          "refs", "reftext", "textlinks", "citedworks", "files")
INDEXED_FORM = "csl-tidy/1"
WATCHED = ("record.json", "pages.txt", "analysis.json", "tags.json", "crossref.json")


def connect(path: Path, readonly: bool = False) -> sqlite3.Connection:
    if readonly:
        conn = sqlite3.connect(f"file:{Path(path).as_posix()}?mode=ro", uri=True, timeout=30)
    else:
        conn = sqlite3.connect(path, timeout=60)
        conn.execute("PRAGMA journal_mode=WAL")
        conn.executescript(SCHEMA)
    conn.row_factory = sqlite3.Row
    return conn


def tell(store: Store) -> None:
    """The library holds other papers than before: the open pages hear it as a "library" event."""
    notes = Notes(store.root / "notes")
    try:
        notes.library_changed()
    finally:
        notes.close()


@contextmanager
def filing(store: Store, conn: sqlite3.Connection):
    """A write to the library's papers: committed, then told to the open pages."""
    with conn:
        yield
    tell(store)


def folder_digest(folder: Path) -> str:
    h = hashlib.sha256(INDEXED_FORM.encode())
    for name in WATCHED:
        path = folder / name
        if path.is_file():
            st = path.stat()
            h.update(f"{name}:{st.st_size}:{st.st_mtime_ns};".encode())
    return h.hexdigest()


def delete(conn: sqlite3.Connection, paper: str) -> None:
    for table in TABLES:
        conn.execute(f"DELETE FROM {table} WHERE id = ?", (paper,))


def _authors(item: dict) -> str:
    return "; ".join(" ".join(filter(None, (a.get("given"), a.get("family") or a.get("literal"))))
                     for a in item.get("author") or [])


def _first_page(evidence: list) -> int | None:
    for ev in evidence or []:
        if ev.get("verified") and ev.get("page"):
            return ev["page"]
    return None


def upsert(conn: sqlite3.Connection, folder: Path) -> None:
    record = read_json(folder / "record.json")
    paper = record["id"]
    delete(conn, paper)
    item = csl_mod.tidy(record["csl"])
    record = {**record, "csl": item}
    analysis = read_json(folder / "analysis.json") or {}
    pages = pages_mod.untag((folder / "pages.txt").read_text(encoding="utf-8")) if (folder / "pages.txt").is_file() else []
    conn.execute(
        "INSERT INTO papers VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        (paper, record["kind"], record.get("parent"), item.get("title"), _authors(item), year(item),
         item.get("container-title"), item.get("container-title-short"), item.get("DOI"), item.get("type"),
         item.get("citation-key"), analysis.get("study_type"), 1 if analysis else 0, len(pages),
         record.get("by_name"), json.dumps(record, sort_keys=True)))
    conn.execute("INSERT INTO papers_fts VALUES (?,?,?,?)",
                 (paper, item.get("title") or "", _authors(item), item.get("abstract") or ""))
    for n, text in enumerate(pages, start=1):
        conn.execute("INSERT INTO pages_fts VALUES (?,?,?)", (paper, n, text))
        conn.execute("INSERT INTO pages_tri VALUES (?,?,?)", (paper, n, text))
    tags = analysis.get("tags") or {}
    for source in ("controlled", "proposed_new"):
        for tag in tags.get(source, []):
            conn.execute("INSERT INTO tags VALUES (?,?,?)", (paper, tag, source))
    for tag in read_json(folder / "tags.json", []) or []:
        conn.execute("INSERT INTO tags VALUES (?,?,?)", (paper, tag, "manual"))
    for n, claim in enumerate(analysis.get("claims") or []):
        page = _first_page(claim.get("evidence"))
        conn.execute("INSERT INTO claims VALUES (?,?,?,?,?,?)",
                     (paper, n, claim.get("kind"), claim.get("strength"), claim.get("text"), page))
        conn.execute("INSERT INTO claims_fts VALUES (?,?,?)", (paper, n, claim.get("text") or ""))
    for m in analysis.get("measurements") or []:
        conn.execute("INSERT INTO measurements VALUES (?,?,?,?,?,?,?)",
                     (paper, m.get("quantity"), m.get("value"), m.get("unit"), m.get("material"),
                      m.get("conditions"), _first_page(m.get("evidence"))))
    for ref in (read_json(folder / "crossref.json") or {}).get("reference") or []:
        if ref.get("DOI"):
            conn.execute("INSERT INTO refs VALUES (?,?)", (paper, ref["DOI"].lower()))
    conn.execute("INSERT INTO files VALUES (?,?)", (paper, folder_digest(folder)))


def refresh(store: Store, full: bool = False) -> dict:
    """Bring index.db in line with the library folders; returns counts."""
    conn = connect(store.index_path)
    with conn:
        if full:
            for table in TABLES:
                conn.execute(f"DELETE FROM {table}")
        known = dict(conn.execute("SELECT id, digest FROM files").fetchall())
        present = store.library_ids()
        changed = 0
        for paper in present:
            folder = store.paper_dir(paper)
            if full or known.get(paper) != folder_digest(folder):
                upsert(conn, folder)
                changed += 1
        removed = [p for p in known if p not in set(present)]
        for paper in removed:
            delete(conn, paper)
    with conn:
        citescan.scan(conn, store.paper_dir)
    total = conn.execute("SELECT COUNT(*) FROM papers").fetchone()[0]
    pages = conn.execute("SELECT COALESCE(SUM(total_pages),0) FROM papers").fetchone()[0]
    conn.close()
    if changed or removed:
        tell(store)
    return {"papers": total, "pages": pages, "changed": changed, "removed": len(removed)}


def dump(path: Path) -> dict:
    """Every table's rows in a canonical order, for comparing an incremental index with a full one."""
    conn = connect(path, readonly=True)
    out = {}
    for table in TABLES:
        rows = [tuple(r) for r in conn.execute(f"SELECT * FROM {table}")]
        out[table] = sorted(rows, key=repr)
    conn.close()
    return out
