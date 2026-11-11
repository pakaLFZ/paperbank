"""OpenAlex work records as plain values: abstracts rebuilt from the inverted index, one shape, merged by id."""

from __future__ import annotations

FIELDS = "id,doi,title,publication_year,cited_by_count,abstract_inverted_index,referenced_works"


def short_id(work_id: str) -> str:
    return work_id.rsplit("/", 1)[-1]


def doi_key(doi: str | None) -> str:
    return (doi or "").lower().removeprefix("https://doi.org/")


def abstract(inverted: dict | None) -> str:
    if not inverted:
        return ""
    return " ".join(word for _, word in sorted((p, w) for w, ps in inverted.items() for p in ps))


def record(work: dict, origin: str) -> dict:
    return {"id": short_id(work["id"]), "year": work.get("publication_year"), "cited": work.get("cited_by_count", 0),
            "doi": doi_key(work.get("doi")) or None, "title": work.get("title") or "", "origin": [origin],
            "abstract": abstract(work.get("abstract_inverted_index")),
            "references": [short_id(r) for r in work.get("referenced_works") or []]}


def merge(rows: list[dict]) -> list[dict]:
    """One row per work; origins collected; sorted by how many queries or seeds found it, then citations."""
    merged: dict[str, dict] = {}
    for row in rows:
        kept = merged.setdefault(row["id"], {**row, "origin": []})
        kept["origin"] += [o for o in row["origin"] if o not in kept["origin"]]
    return sorted(merged.values(), key=lambda r: (-len(r["origin"]), -(r["cited"] or 0), r["id"]))


def mark_library(rows: list[dict], library_dois: dict[str, str]) -> list[dict]:
    return [{**row, "paperbank": library_dois.get(doi_key(row["doi"]))} for row in rows]


def accumulate(seen: dict, rows: list[dict], run: str) -> dict:
    """Fold one run into the store of every work ever found, keyed by OpenAlex id."""
    out = dict(seen)
    for row in rows:
        kept = dict(out.get(row["id"], {"first_seen": run, "runs": []}))
        kept.update({k: v for k, v in row.items() if k != "origin"})
        kept["runs"] = kept["runs"] + [{"run": run, "origin": row["origin"]}]
        out[row["id"]] = kept
    return out
