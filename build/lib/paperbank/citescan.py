"""The scan for library papers cited in each other's text (linking.py), kept in index.db.

  reftext    each paper's squashed text after page 1 (zlib) and where its pages start; gone when the paper is indexed again
  textlinks  id cites `cited`, last named on `page`
  citedworks what the registry's list of `id` says of each work with a DOI, for those the library does not hold

A paper without a `reftext` row is new or changed: its text is searched for every library paper, and every other text for
it. So one new paper costs a moment, and a whole library (740 papers, 37 million letters) about ten seconds, once.
"""

from __future__ import annotations

import json
import sqlite3
import zlib
from collections import defaultdict
from collections.abc import Callable
from pathlib import Path

from . import linking
from .store import read_json

SCHEMA = """
CREATE TABLE IF NOT EXISTS reftext (id TEXT PRIMARY KEY, starts TEXT, text BLOB);
CREATE TABLE IF NOT EXISTS textlinks (id TEXT, cited TEXT, page INTEGER);
CREATE TABLE IF NOT EXISTS citedworks (id TEXT, doi TEXT, title TEXT, author TEXT, year INTEGER, container TEXT);
CREATE INDEX IF NOT EXISTS citedworks_id ON citedworks(id);
CREATE INDEX IF NOT EXISTS citedworks_doi ON citedworks(doi);
CREATE INDEX IF NOT EXISTS textlinks_id ON textlinks(id);
CREATE INDEX IF NOT EXISTS textlinks_cited ON textlinks(cited);
"""
# Supporting Information goes where its article goes, as on the Topics page.
PAPERS = "(kind != 'supporting-information' OR kind IS NULL)"


def read_texts(conn: sqlite3.Connection, fresh: set[str]) -> None:
    """Keep the squashed text of each fresh paper; the page table has no index by paper, so it is read through once."""
    pages = defaultdict(list)
    for paper, number, text in conn.execute("SELECT id, page, text FROM pages_fts"):
        if paper in fresh:
            pages[paper].append((number, text))
    for paper in sorted(fresh):
        text, starts = linking.body([page for _, page in sorted(pages[paper])])
        conn.execute("INSERT INTO reftext VALUES (?, ?, ?)", (paper, json.dumps(starts), zlib.compress(text.encode(), 6)))


def read_lists(conn: sqlite3.Connection, fresh: set[str], paper_dir: Callable[[str], Path]) -> None:
    """Keep what each fresh paper's registry list says of the works it cites."""
    for paper in sorted(fresh):
        conn.execute("DELETE FROM citedworks WHERE id = ?", (paper,))
        for reference in (read_json(paper_dir(paper) / "crossref.json") or {}).get("reference") or []:
            work = linking.cited_work(reference)
            if work:
                conn.execute("INSERT INTO citedworks VALUES (?, ?, ?, ?, ?, ?)", (paper, *work.values()))


def scan(conn: sqlite3.Connection, paper_dir: Callable[[str], Path]) -> int:
    """Bring the three tables in line with the papers; returns how many papers were new to them."""
    targets = {}
    for row in conn.execute(f"SELECT id, title, authors, year, doi FROM papers WHERE {PAPERS}"):
        targets[row["id"]] = linking.target(dict(row))
    fresh = set(targets) - {row[0] for row in conn.execute("SELECT id FROM reftext")}
    if not fresh:
        return 0
    read_texts(conn, fresh)
    read_lists(conn, fresh, paper_dir)
    for paper in fresh:
        conn.execute("DELETE FROM textlinks WHERE id = ? OR cited = ?", (paper, paper))
    every = linking.anchors(list(targets.values()))
    new = linking.anchors([targets[paper] for paper in sorted(fresh)])
    for row in conn.execute("SELECT id, starts, text FROM reftext ORDER BY id").fetchall():
        if row["id"] not in targets:
            continue
        begins = every if row["id"] in fresh else new
        cited = linking.mentions(targets[row["id"]], zlib.decompress(row["text"]).decode(), json.loads(row["starts"]), begins)
        for paper, page in sorted(cited.items()):
            conn.execute("INSERT INTO textlinks VALUES (?, ?, ?)", (row["id"], paper, page))
    return len(fresh)


def found(conn: sqlite3.Connection) -> tuple[set[tuple[str, str]], dict[tuple[str, str], int]]:
    """(pairs the registry's lists give, {pair: page} the text gives), each pair (citing, cited)."""
    listed = set()
    for citing, cited in conn.execute("SELECT DISTINCT r.id, p.id FROM refs r JOIN papers p ON p.doi = r.doi WHERE p.id != r.id"):
        listed.add((citing, cited))
    text = {}
    try:
        for citing, cited, page in conn.execute("SELECT id, cited, page FROM textlinks"):
            text[(citing, cited)] = page
    except sqlite3.OperationalError:  # an index from before the scan, not yet refreshed
        pass
    return listed, text


def missing(conn: sqlite3.Connection, citing: str | None = None) -> list[dict]:
    """The works the library cites and does not hold (linking.missing), all or only one paper's."""
    held = [linking.target(dict(row)) for row in conn.execute("SELECT id, title, authors, year, doi FROM papers")]
    columns = "SELECT c.id, c.doi, c.title, c.author, c.year, c.container FROM citedworks c"
    try:
        if citing:
            rows = conn.execute(f"{columns} WHERE c.doi IN (SELECT doi FROM citedworks WHERE id = ?)", (citing,)).fetchall()
        else:
            rows = conn.execute(columns).fetchall()
    except sqlite3.OperationalError:  # an index from before the scan, not yet refreshed
        return []
    return linking.missing([dict(row) for row in rows], held, citing)
