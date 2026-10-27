"""Retrieve what the library already says about an idea: overlapping claims and pages, ranked and fused.

This is retrieval, not a judgement: it returns the evidence an agent or a person reads to decide
whether the idea is open, partly done or done, which is then recorded with `ideas update --query
'{"novelty": {...}}'`.
"""

from __future__ import annotations

import sqlite3

from ..query import rrf
from .record import search_words


def or_query(words: list[str]) -> str:
    return " OR ".join('"' + w.replace('"', '""') + '"' for w in words)


def overlaps(conn: sqlite3.Connection, idea: dict, limit: int = 10) -> dict:
    words = search_words(" ".join(idea.get(k, "") for k in ("title", "thesis", "description")))
    if not words:
        return {"words": [], "hits": []}
    match = or_query(words)
    claims = conn.execute(
        "SELECT c.id, c.n, c.text, c.page, p.title, p.year FROM claims_fts f JOIN claims c ON c.id = f.id AND c.n = f.n "
        "JOIN papers p ON p.id = c.id WHERE claims_fts MATCH ? ORDER BY bm25(claims_fts) LIMIT 40", (match,)).fetchall()
    pages = conn.execute(
        "SELECT s.id, s.page, snippet(pages_fts, 2, '[', ']', ' … ', 18) AS snip, p.title, p.year "
        "FROM pages_fts s JOIN papers p ON p.id = s.id WHERE pages_fts MATCH ? ORDER BY bm25(pages_fts) LIMIT 40",
        (match,)).fetchall()
    found: dict[str, dict] = {}
    for row in claims:
        key = f"claim:{row['id']}:{row['n']}"
        found[key] = {"kind": "claim", "id": row["id"], "page": row["page"], "text": row["text"],
                      "title": row["title"], "year": row["year"]}
    for row in pages:
        key = f"page:{row['id']}:{row['page']}"
        found[key] = {"kind": "page", "id": row["id"], "page": row["page"], "text": " ".join(row["snip"].split()),
                      "title": row["title"], "year": row["year"]}
    cited = {ref.get("paper") for ref in idea.get("based_on", [])}
    fused = rrf([[f"claim:{r['id']}:{r['n']}" for r in claims], [f"page:{r['id']}:{r['page']}" for r in pages]])
    hits = []
    for key, score in fused[:limit]:
        hit = found[key]
        hits.append({**hit, "score": round(score, 4), "already_cited": hit["id"] in cited})
    return {"words": words, "hits": hits}
