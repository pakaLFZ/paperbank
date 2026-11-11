"""Registry CSL-JSON (or the CSL a person states for a document without a DOI) to the stored record's CSL, the citation key and the by-name file name."""

from __future__ import annotations

import re
import unicodedata

VOLATILE = {"indexed", "deposited", "score", "is-referenced-by-count", "reference", "references-count",
            "reference-count", "content-domain", "relation", "license", "link", "member", "prefix",
            "funder", "assertion", "update-policy", "journal-issue", "created", "resource", "source"}
SHORT_TITLE_WORDS = 6
CROSSREF_TO_CSL_TYPE = {"journal-article": "article-journal", "proceedings-article": "paper-conference",
                        "book-chapter": "chapter", "posted-content": "article", "dissertation": "thesis",
                        "monograph": "book", "edited-book": "book", "reference-entry": "entry"}
STATED_KINDS_WITH_CSL_TYPE = ("thesis", "report", "book")


def ascii_fold(text: str) -> str:
    return unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()


def strip_markup(text: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", text)).strip()


def first(value):
    if isinstance(value, list):
        return value[0] if value else None
    return value


def stored(raw: dict, paper: str) -> dict:
    item = {k: v for k, v in raw.items() if k not in VOLATILE}
    for key in ("title", "container-title", "container-title-short", "original-title", "short-title"):
        if isinstance(item.get(key), list):
            item[key] = item[key][0] if item[key] else None
        if isinstance(item.get(key), str):
            item[key] = strip_markup(item[key])
        if item.get(key) is None:
            item.pop(key, None)
    if isinstance(item.get("abstract"), str):
        item["abstract"] = strip_markup(item["abstract"])
    if item.get("DOI"):
        item["DOI"] = item["DOI"].lower()
    item["type"] = CROSSREF_TO_CSL_TYPE.get(item.get("type", ""), item.get("type") or "article")
    item["id"] = paper
    item["citation-key"] = citation_key(item)
    return item


def person(name: str) -> dict:
    """'Tian Lu' or 'Lu, Tian' to {"family": "Lu", "given": "Tian"}; a single word is a family name."""
    if "," in name:
        family, given = name.split(",", 1)
    else:
        given, _, family = name.strip().rpartition(" ")
    out = {"family": family.strip()}
    if given.strip():
        out["given"] = given.strip()
    return out


def stated(paper: str, *, title: str, authors: list[str], issued: int, kind: str | None, url: str | None = None,
           version: str | None = None, publisher: str | None = None) -> dict:
    """CSL-JSON for a document without a DOI, from metadata a person states. A thesis, report or book keeps its CSL type; any other kind is CSL type `document` with the kind as genre (`manual` gives `Manual`, `lecture` gives `Lecture`); with no author the record carries an empty author list; a book's version is its `edition`."""
    item = {"type": kind if kind in STATED_KINDS_WITH_CSL_TYPE else "document", "title": title, "issued": {"date-parts": [[issued]]}, "author": []}
    for name in authors:
        item["author"].append(person(name))
    if kind and kind not in STATED_KINDS_WITH_CSL_TYPE:
        item["genre"] = kind.capitalize()
    if version:
        item["edition" if kind == "book" else "version"] = version
    if url:
        item["URL"] = url
    if publisher:
        item["publisher"] = publisher
    item["id"] = paper
    item["citation-key"] = citation_key(item)
    return item


def year(item: dict) -> int | None:
    for key in ("issued", "published-print", "published-online", "published"):
        parts = (item.get(key) or {}).get("date-parts") or []
        if parts and parts[0] and parts[0][0]:
            return int(parts[0][0])
    return None


def first_author(item: dict) -> str:
    authors = item.get("author") or item.get("editor") or []
    if not authors:
        return "Anon"
    a = authors[0]
    name = a.get("family") or a.get("literal") or a.get("name") or "Anon"
    return re.sub(r"[^A-Za-z]", "", ascii_fold(name)) or "Anon"


def title_words(item: dict) -> list[str]:
    title = ascii_fold(item.get("title") or "untitled")
    return [w for w in re.split(r"[^A-Za-z0-9]+", title) if w]


def citation_key(item: dict) -> str:
    skip = {"a", "an", "the", "on", "of", "in", "and", "for", "to"}
    word = next((w for w in title_words(item) if w.lower() not in skip), "Untitled")
    return f"{first_author(item)}{year(item) or 'nd'}{word.capitalize()}"


def journal_abbrev(item: dict) -> str:
    name = (item.get("container-title-short") or item.get("container-title") or item.get("publisher")
            or item.get("genre") or "NoVenue")
    return re.sub(r"[^A-Za-z0-9]", "", ascii_fold(name))[:30] or "NoVenue"


def by_name(item: dict, paper: str) -> str:
    short = "-".join(title_words(item)[:SHORT_TITLE_WORDS])[:60] or "Untitled"
    return f"{first_author(item)}_{year(item) or 'nd'}_{journal_abbrev(item)}_{short}_{paper[:8]}.pdf"
