"""What a citation in the reader points to (spec/reader/citations.md), answered from the library's own files and index; the registry's record of a cited DOI is asked for separately and kept in memory, never on disk.

  GET /api/cited/<paper>?text=<printed entry>&n=<number>&label=<printed label>
      {"reference": {n, label, text, doi, by, paper, citation, source} | null}
  GET /api/cited-work?doi=<doi>&style=<style>
      {doi, citation: {text, style}}
"""

from __future__ import annotations

import datetime
import threading
import urllib.error

from .. import cited as cited_mod
from .. import citeformat, citestyles, csl, resolver
from .. import config as config_mod
from .. import policy as policy_mod
from ..doi import normalise
from ..identity import resolve_prefix
from ..refusal import Refusal
from ..store import read_json
from .routes import csl_item, formatted, paper_rows, retitle

WORKS: dict[str, dict] = {}
WORKS_MAX = 2000
WORKS_LOCK = threading.Lock()


def library_paper(conn, doi: str | None, text: str, also: str, title_words_min: int) -> tuple[dict | None, str | None]:
    if doi:
        rows = paper_rows(conn, "doi = ?", (doi,))
        if rows:
            return rows[0], "doi"
    papers = []
    for row in conn.execute("SELECT id, title, year FROM papers"):
        papers.append(dict(row))
    found = cited_mod.titled(text, also, papers, title_words_min)
    if not found:
        return None, None
    return paper_rows(conn, "id = ?", (found["id"],))[0], "title"


def cited(conn, store, notes, paper: str, args: dict) -> dict:
    printed, asked_n = args.get("text") or "", args.get("n") or ""
    if not printed.strip() and not asked_n.isdigit():
        raise Refusal("missing_args", "the printed entry (text=) or a bracketed number (n=)",
                      f"GET /api/cited/{paper[:12]}?text=<the entry as printed> or ?n=12")
    policy = store.policy()
    match_words_min = policy_mod.setting(policy, "cited_match_words_min")
    title_words_min = policy_mod.setting(policy, "cited_title_words_min")
    references = (read_json(store.paper_dir(paper) / "crossref.json") or {}).get("reference") or []
    label, text = cited_mod.entry(printed)
    n = cited_mod.number(label) or (int(asked_n) if asked_n.isdigit() else None)
    source = "pdf"
    if text:
        reference = cited_mod.registry_reference(text, n, references, match_words_min, title_words_min)
    elif n and n <= len(references):
        reference = references[n - 1]
        text = cited_mod.registry_text(reference)
        source = "registry"
    else:
        return {"reference": None}
    doi = cited_mod.printed_doi(printed if source == "pdf" else text)
    if not doi and reference and reference.get("DOI"):
        doi = normalise(reference["DOI"])
    also = cited_mod.reference_title(reference) if reference else ""
    found, by = library_paper(conn, doi, text, also, title_words_min)
    if not cited_mod.is_reference(printed if source == "pdf" else text, bool(doi or reference or found), datetime.date.today().year):
        return {"reference": None}
    style = args.get("style") or notes.setting("cite_style", citestyles.DEFAULT)
    shown, citation = None, None
    if found:
        found = retitle([found], notes.titles())[0]
        shown = {
            "id": found["id"],
            "label": found["label"],
            "title": found["title"],
            "authors": found["authors"],
            "year": found["year"],
            "container": found["container"],
        }
        citation = {
            "text": formatted(csl_item(conn, found["id"]), style),
            "style": style,
        }
    reference = {
        "n": n,
        "label": label or args.get("label") or None,
        "text": text,
        "doi": doi,
        "by": by,
        "paper": shown,
        "citation": citation,
        "source": source,
    }
    return {"reference": reference}


def registry_record(doi: str) -> dict:
    with WORKS_LOCK:
        if doi in WORKS:
            return WORKS[doi]
    try:
        mailto = config_mod.load().get("mailto")
    except Refusal:
        mailto = None
    try:
        got = resolver.csl_for_doi(doi, mailto)
    except (urllib.error.URLError, TimeoutError, OSError):
        raise Refusal("registry_unreachable", f"an answer from doi.org for {doi}",
                      "check the network (set https_proxy if one is needed), then point at the citation again") from None
    if not got:
        raise Refusal("unknown_doi", f"a registry record for DOI {doi}", f"check the DOI at https://doi.org/{doi}")
    item = csl.stored(got[1], doi)
    with WORKS_LOCK:
        while len(WORKS) >= WORKS_MAX:
            WORKS.pop(next(iter(WORKS)))
        WORKS[doi] = item
    return item


def cited_work(notes, args: dict) -> dict:
    doi = normalise(args.get("doi") or "")
    if not doi.startswith("10.") or "/" not in doi:
        raise Refusal("missing_args", "a DOI (doi=10.xxxx/...)", "GET /api/cited-work?doi=10.1038/nature14539")
    style = args.get("style") or notes.setting("cite_style", citestyles.DEFAULT)
    text = citeformat.to_text([registry_record(doi)], citestyles.path(style))[0]
    citation = {
        "text": text,
        "style": style,
    }
    return {"doi": doi, "citation": citation}


def cited_routes(handler, path: str, args: dict, conn, notes, store, ids: list[str]) -> bool:
    if path == "/api/cited-work":
        handler.json(cited_work(notes, args))
        return True
    if path.startswith("/api/cited/"):
        handler.json(cited(conn, store, notes, resolve_prefix(path.rsplit("/", 1)[1], ids), args))
        return True
    return False
