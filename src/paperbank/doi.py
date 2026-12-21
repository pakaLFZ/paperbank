"""DOI candidates in page text and file names, in order of first appearance."""

from __future__ import annotations

import re

DOI_IN_TEXT = re.compile(r"\b10\.\d{4,9}/[^\s\"<>{}|\\^`]+", re.IGNORECASE)
DOI_IN_FILENAME = re.compile(r"10\.\d{4,9}[_/][A-Za-z0-9._;()\-]+")
ARXIV_ID = re.compile(r"\barxiv[:\s]*(\d{4}\.\d{4,5})(v\d+)?", re.IGNORECASE)
ARXIV_FILENAME = re.compile(r"^(?:arxiv[_.\-\s]*)?(\d{4}\.\d{4,5})(?:v\d+)?(?:\s*\(\d+\))?\.pdf$", re.IGNORECASE)
TRAILING = ".,;:'\"”’"


def normalise(doi: str) -> str:
    doi = doi.strip()
    doi = re.sub(r"^(https?://)?(dx\.)?doi\.org/", "", doi, flags=re.IGNORECASE)
    doi = re.sub(r"^doi:\s*", "", doi, flags=re.IGNORECASE)
    while doi and doi[-1] in TRAILING + ")]":
        if doi[-1] in ")]":
            opener = "(" if doi[-1] == ")" else "["
            if doi.count(opener) >= doi.count(doi[-1]):
                break
        doi = doi[:-1]
    return doi.lower()


def candidates(text: str) -> list[str]:
    joined = re.sub(r"(10\.\d{4,9}/\S*?)-\n(\S)", r"\1\2", text)
    found: list[str] = []
    for match in DOI_IN_TEXT.finditer(joined):
        doi = normalise(match.group(0).split("](")[0])
        if "/" in doi and doi.split("/", 1)[1] and doi not in found:
            found.append(doi)
    return found


def cited(text: str, cite_line_patterns: list[str], reach: int = 300) -> list[str]:
    """DOIs starting within `reach` characters after a cover page's own citation line ("To cite this article: ...")."""
    found: list[str] = []
    for pattern in cite_line_patterns:
        for line in re.finditer(pattern, text, re.IGNORECASE):
            for hit in DOI_IN_TEXT.finditer(text, line.end()):
                if hit.start() - line.end() > reach:
                    break
                doi = normalise(hit.group(0).split("](")[0])
                if doi not in found:
                    found.append(doi)
    return found


def from_filename(name: str) -> str | None:
    match = DOI_IN_FILENAME.search(name)
    if not match:
        return None
    prefix, _, suffix = match.group(0).replace("_", "/", 1).partition("/")
    suffix = re.sub(r"\.pdf$", "", suffix, flags=re.IGNORECASE)
    return normalise(f"{prefix}/{suffix}") if suffix else None


def arxiv_ids(text: str) -> list[str]:
    found: list[str] = []
    for match in ARXIV_ID.finditer(text):
        if match.group(1) not in found:
            found.append(match.group(1))
    return found


def arxiv_from_filename(name: str) -> str | None:
    """The arXiv id of a file named as arXiv serves it, or None.

    Accepts "2610.36647v1.pdf", a browser copy "2610.36647v1 (1).pdf" and "arXiv_2610.36647.pdf"; any other
    name gives None, so a journal's file name never reads as an arXiv id.
    """
    match = ARXIV_FILENAME.match(name.replace("\\", "/").rsplit("/", 1)[-1].strip())
    return match.group(1) if match else None


def arxiv_doi(arxiv_id: str) -> str:
    """The DOI arXiv registers with DataCite for a new-style id, normalised: 10.48550/arxiv.<id>."""
    return f"10.48550/arxiv.{arxiv_id}"


def arxiv_candidates(text: str, name: str) -> list[str]:
    """arXiv ids printed in `text` (the margin stamp) in order, then the one in file `name` if not already found."""
    found = arxiv_ids(text)
    named = arxiv_from_filename(name or "")
    if named and named not in found:
        found.append(named)
    return found


def without_si_suffix(dois: list[str], suffixes: list[str]) -> list[str]:
    """Map a Supporting Information DOI (e.g. 10.1021/x.8b01408.s001) to its article DOI, keeping order."""
    out: list[str] = []
    for doi in dois:
        for suffix in suffixes:
            doi = re.sub(suffix, "", doi)
        if doi not in out:
            out.append(doi)
    return out
