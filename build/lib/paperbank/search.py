"""Read-side queries over index.db: filter, ranked page search, claim search, references."""

from __future__ import annotations

import json
import sqlite3

from .query import compile_filter, fts_terms
from .refusal import Refusal

SUMMARY = ("id", "citation_key", "title", "authors", "year", "container_short", "doi", "kind", "type",
           "study_type", "analysed", "total_pages", "by_name")


def _row(row: sqlite3.Row) -> dict:
    return {k: row[k] for k in SUMMARY}


def filter_papers(conn: sqlite3.Connection, query: dict, limit: int) -> list[dict]:
    where, params = compile_filter(query)
    rows = conn.execute(f"SELECT * FROM papers p WHERE {where} ORDER BY p.year DESC, p.title LIMIT ?",
                        (*params, limit)).fetchall()
    return [_row(r) for r in rows]


def search_pages(conn: sqlite3.Connection, text: str, where: dict, limit: int, exact: bool, typing: bool = False) -> list[dict]:
    clause, params = compile_filter(where)
    if exact:
        if len(text.strip()) < 3:
            raise Refusal("bad_search", "an exact search string of at least 3 characters",
                          "paperbank search 'Al(HCOO)3' --exact")
        table, match = "pages_tri", '"' + text.replace('"', '""') + '"'
    else:
        table, match = "pages_fts", fts_terms(text, typing)
    sql = (f"SELECT s.id, s.page, bm25({table}) AS score, "
           f"snippet({table}, 2, '[', ']', ' … ', 16) AS snippet, p.title, p.year, p.doi "
           f"FROM {table} s JOIN papers p ON p.id = s.id WHERE {table} MATCH ? AND {clause} "
           f"ORDER BY score LIMIT ?")
    rows = conn.execute(sql, (match, *params, limit)).fetchall()
    return [{"id": r["id"], "page": r["page"], "score": round(r["score"], 3), "snippet": r["snippet"],
             "title": r["title"], "year": r["year"], "doi": r["doi"]} for r in rows]


def search_meta(conn: sqlite3.Connection, text: str, where: dict, limit: int, typing: bool = False) -> list[dict]:
    clause, params = compile_filter(where)
    sql = ("SELECT p.*, bm25(papers_fts) AS score FROM papers_fts f JOIN papers p ON p.id = f.id "
           f"WHERE papers_fts MATCH ? AND {clause} ORDER BY score LIMIT ?")
    rows = conn.execute(sql, (fts_terms(text, typing), *params, limit)).fetchall()
    return [{**_row(r), "score": round(r["score"], 3)} for r in rows]


def search_claims(conn: sqlite3.Connection, text: str, where: dict, limit: int) -> list[dict]:
    clause, params = compile_filter(where)
    sql = ("SELECT c.id, c.n, c.kind, c.strength, c.text, c.page, p.title, p.year, bm25(claims_fts) AS score "
           "FROM claims_fts f JOIN claims c ON c.id = f.id AND c.n = f.n JOIN papers p ON p.id = c.id "
           f"WHERE claims_fts MATCH ? AND {clause} ORDER BY score LIMIT ?")
    rows = conn.execute(sql, (fts_terms(text), *params, limit)).fetchall()
    return [{k: r[k] for k in ("id", "n", "kind", "strength", "text", "page", "title", "year")} |
            {"score": round(r["score"], 3)} for r in rows]


def references(conn: sqlite3.Connection, paper: str) -> dict:
    row = conn.execute("SELECT doi FROM papers WHERE id = ?", (paper,)).fetchone()
    cites = conn.execute("SELECT r.doi, p.id, p.title FROM refs r LEFT JOIN papers p ON p.doi = r.doi "
                         "WHERE r.id = ? ORDER BY r.rowid", (paper,)).fetchall()
    cited_by = []
    if row and row["doi"]:
        cited_by = conn.execute("SELECT p.id, p.title, p.year FROM refs r JOIN papers p ON p.id = r.id "
                                "WHERE r.doi = ?", (row["doi"],)).fetchall()
    return {"cites": [{"doi": r["doi"], "in_library": r["id"], "title": r["title"]} for r in cites],
            "cites_in_library": sum(1 for r in cites if r["id"]),
            "cited_by_in_library": [{"id": r["id"], "title": r["title"], "year": r["year"]} for r in cited_by]}


def record(conn: sqlite3.Connection, paper: str) -> dict | None:
    row = conn.execute("SELECT record FROM papers WHERE id = ?", (paper,)).fetchone()
    return json.loads(row[0]) if row else None


def tag_counts(conn: sqlite3.Connection) -> list[dict]:
    rows = conn.execute("SELECT tag, source, COUNT(DISTINCT id) AS n FROM tags GROUP BY tag, source "
                        "ORDER BY n DESC, tag").fetchall()
    return [{"tag": r["tag"], "source": r["source"], "papers": r["n"]} for r in rows]
