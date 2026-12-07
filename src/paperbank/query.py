"""Filter JSON to an SQL WHERE clause over the `papers` table, and rank fusion.

Accepted keys (any subset; all must hold):
  id        prefix of the sha256
  title     words that must all appear in the title
  author    substring of any author's family or given name
  year      integer, or {"gte": y, "lte": y}
  container substring of the journal's full or short name
  doi       exact DOI, or null for papers without one
  type      CSL type, e.g. "article-journal"
  kind      "paper" or "supporting-information"
  tags      {"all": [...]} and/or {"any": [...]}
  study_type  value from the analysis
  measurement {"quantity": substring, "unit": exact}
  analysed  true or false
"""

from __future__ import annotations

from .refusal import Refusal

KEYS = ("id", "title", "author", "year", "container", "doi", "type", "kind", "tags", "study_type",
        "measurement", "analysed")
FIX = "paperbank schema query"


def _refuse(missing: str, given: object) -> Refusal:
    return Refusal("bad_query", missing, FIX, given=given)


def compile_filter(query: dict) -> tuple[str, list]:
    if not isinstance(query, dict):
        raise _refuse("a JSON object of filter keys", query)
    unknown = sorted(set(query) - set(KEYS))
    if unknown:
        raise _refuse(f"only these keys: {', '.join(KEYS)}", unknown)
    clauses: list[str] = []
    params: list = []
    for key, value in query.items():
        if key == "id":
            clauses.append("p.id LIKE ?")
            params.append(str(value).lower() + "%")
        elif key == "title":
            for word in str(value).split():
                clauses.append("p.title LIKE ?")
                params.append(f"%{word}%")
        elif key == "author":
            clauses.append("p.authors LIKE ?")
            params.append(f"%{value}%")
        elif key == "year":
            if isinstance(value, int):
                clauses.append("p.year = ?")
                params.append(value)
            elif isinstance(value, dict) and set(value) <= {"gte", "lte"} and value:
                for op, sql in (("gte", ">="), ("lte", "<=")):
                    if op in value:
                        clauses.append(f"p.year {sql} ?")
                        params.append(int(value[op]))
            else:
                raise _refuse('year as an integer or {"gte": y, "lte": y}', value)
        elif key == "container":
            clauses.append("(p.container LIKE ? OR p.container_short LIKE ?)")
            params += [f"%{value}%", f"%{value}%"]
        elif key == "doi":
            if value is None:
                clauses.append("p.doi IS NULL")
            else:
                clauses.append("p.doi = ?")
                params.append(str(value).lower())
        elif key in ("type", "kind", "study_type"):
            clauses.append(f"p.{key} = ?")
            params.append(value)
        elif key == "analysed":
            clauses.append("p.analysed = ?")
            params.append(1 if value else 0)
        elif key == "tags":
            if not isinstance(value, dict) or not set(value) <= {"all", "any"} or not value:
                raise _refuse('tags as {"all": [...]} and/or {"any": [...]}', value)
            for tag in value.get("all", []):
                clauses.append("EXISTS (SELECT 1 FROM tags t WHERE t.id = p.id AND t.tag = ?)")
                params.append(tag)
            if value.get("any"):
                marks = ",".join("?" * len(value["any"]))
                clauses.append(f"EXISTS (SELECT 1 FROM tags t WHERE t.id = p.id AND t.tag IN ({marks}))")
                params += list(value["any"])
        elif key == "measurement":
            if not isinstance(value, dict) or not set(value) <= {"quantity", "unit"} or not value:
                raise _refuse('measurement as {"quantity": "...", "unit": "..."}', value)
            sub = ["m.id = p.id"]
            if "quantity" in value:
                sub.append("m.quantity LIKE ?")
                params.append(f"%{value['quantity']}%")
            if "unit" in value:
                sub.append("m.unit = ?")
                params.append(value["unit"])
            clauses.append(f"EXISTS (SELECT 1 FROM measurements m WHERE {' AND '.join(sub)})")
    return (" AND ".join(clauses) or "1"), params


def fts_terms(text: str, typing: bool = False) -> str:
    """Free text to an FTS5 query where every word must appear, with no operator syntax leaking; typing makes the last word a prefix, so a search field narrows as each letter arrives."""
    words = [w.replace('"', '""') for w in text.split() if w.strip()]
    if not words:
        raise Refusal("bad_search", "at least one search word", "paperbank search 'linker rotation'")
    terms = [f'"{w}"' for w in words]
    if typing:
        terms[-1] += "*"
    return " ".join(terms)


def rrf(rankings: list[list[str]], k: int = 60) -> list[tuple[str, float]]:
    scores: dict[str, float] = {}
    for ranking in rankings:
        for rank, key in enumerate(ranking, start=1):
            scores[key] = scores.get(key, 0.0) + 1.0 / (k + rank)
    return sorted(scores.items(), key=lambda kv: -kv[1])
