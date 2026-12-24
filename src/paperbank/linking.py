"""Which library papers a paper's own text cites: the text fallback for a paper whose registry record lists no references, or leaves some without a DOI. Values in, values out.

A PDF breaks titles over lines, hyphenates them and prints ligatures, so everything is compared "squashed": compatibility
forms unfolded, case folded, letters and digits only. A cited paper is found by its DOI, or by its title when the entry around
the title also names the paper's first author or its year; a short title ("Flexible metal-organic frameworks", which is also
an ordinary phrase) needs both. The first page is not read: it prints the paper's own title and DOI, and publishers' boxes of
related articles.
"""

from __future__ import annotations

import re
import unicodedata
from bisect import bisect_right
from collections import defaultdict

ANCHOR = 11        # characters of a title or DOI looked up at every position of the text
SHORT_TITLE = 60   # squashed characters under which a title needs the author and the year
LEAST_TITLE = 20   # shorter titles are never searched for
AROUND = 260       # squashed characters on each side of a title that count as its entry
FEW = 200          # with fewer things to look for than this, each is searched for by itself
YEARS_AHEAD = 1    # a paper may cite one that is dated this much later (online first, preprints)


def squash(text: str) -> str:
    folded = unicodedata.normalize("NFKD", text).casefold()
    return "".join(ch for ch in folded if ch.isalnum())


def body(pages: list[str]) -> tuple[str, list[int]]:
    """The squashed text after page 1 (all of a one-page paper), and where each page starts in it, page 1 at 0."""
    text, starts = "", [0]
    for page in pages[1:] if len(pages) > 1 else pages:
        if len(pages) > 1:
            starts.append(len(text))
        text += squash(page)
    return text, starts


def target(paper: dict) -> dict:
    """What is searched for: {id, title, doi, family, year}; `authors` is "Given Family; Given Family"."""
    first = (paper.get("authors") or "").split(";")[0].split()
    title = squash(re.sub(r"<[^>]+>", " ", paper.get("title") or ""))
    return {"id": paper["id"], "title": title if len(title) >= LEAST_TITLE else "", "doi": squash(paper.get("doi") or ""),
            "family": squash(first[-1]) if first else "", "year": paper.get("year")}


def anchors(targets: list[dict]) -> dict[str, list[tuple[str, dict]]]:
    """The first characters of every title and DOI, each with what it begins."""
    out = defaultdict(list)
    for each in targets:
        for key in (each["title"], each["doi"]):
            if len(key) >= ANCHOR:
                out[key[:ANCHOR]].append((key, each))
    return dict(out)


def is_entry(text: str, start: int, end: int, wanted: dict) -> bool:
    """True when the words around a title are its reference entry: they name its first author, its year, or (a short title) both."""
    near = text[max(0, start - AROUND):start] + " " + text[end:end + AROUND]
    author = bool(wanted["family"]) and wanted["family"] in near
    year = wanted["year"]
    dated = bool(year) and any(str(each) in near for each in (year, year - 1, year + 1))
    return author and dated if end - start < SHORT_TITLE else author or dated


def places(text: str, begins: dict[str, list[tuple[str, dict]]]):
    """(position, the titles and DOIs that stand there whole), the longest only: one DOI may begin another."""
    if len(begins) < FEW:
        spots = []
        for start in begins:
            at = text.find(start)
            while at >= 0:
                spots.append(at)
                at = text.find(start, at + 1)
        spots.sort()
    else:
        spots = (at for at in range(len(text) - ANCHOR + 1) if text[at:at + ANCHOR] in begins)
    for at in spots:
        whole = [(key, wanted) for key, wanted in begins[text[at:at + ANCHOR]] if text.startswith(key, at)]
        longest = max((len(key) for key, _ in whole), default=0)
        yield at, [(key, wanted) for key, wanted in whole if len(key) == longest]


def mentions(own: dict, text: str, starts: list[int], begins: dict[str, list[tuple[str, dict]]]) -> dict[str, int]:
    """{id of a library paper cited in the body of `own` (a target): the last page that names it}; reference lists stand at the end, so that is the entry's page."""
    found: dict[str, int] = {}
    for at, standing in places(text, begins):
        for key, wanted in standing:
            if wanted["id"] == own["id"] or (own["title"] and wanted["title"] == own["title"]):
                continue
            if own["year"] and wanted["year"] and wanted["year"] > own["year"] + YEARS_AHEAD:
                continue
            if key == wanted["doi"] or is_entry(text, at, at + len(key), wanted):
                found[wanted["id"]] = bisect_right(starts, at)
    return found


def cited_work(reference: dict) -> dict | None:
    """What a registry reference says of the work it names, or None without a DOI."""
    doi = str(reference.get("DOI") or "").strip().lower()
    if not doi:
        return None
    title = reference.get("article-title") or reference.get("volume-title") or ""
    year = re.search(r"\d{4}", str(reference.get("year") or ""))
    return {"doi": doi, "title": " ".join(re.sub(r"<[^>]+>", "", str(title)).split()), "author": str(reference.get("author") or "").strip(" ,;"),
            "year": int(year.group()) if year else None, "container": str(reference.get("journal-title") or "").strip()}


def missing(cited: list[dict], held: list[dict], citing: str | None = None) -> list[dict]:
    """The works library papers cite that the library does not hold, the most cited first.

    cited: one {id, doi, title, author, year, container} for each reference with a DOI; held: the library's targets; citing: only
    the works this paper cites. Each work is told as fully as any of the lists tells it, with `cited_by`, the papers citing it.
    One held under another DOI (a preprint and its article) is known by its title."""
    dois, titles = {each["doi"] for each in held}, {each["title"] for each in held if each["title"]}
    works: dict[str, dict] = {}
    for each in cited:
        work = works.setdefault(each["doi"], {"doi": each["doi"], "title": "", "author": "", "year": None, "container": "", "cited_by": []})
        for part in ("title", "author", "container"):
            if len(each[part] or "") > len(work[part]):
                work[part] = each[part]
        work["year"] = work["year"] or each["year"]
        if each["id"] not in work["cited_by"]:
            work["cited_by"].append(each["id"])
    wanted = [work for work in works.values() if squash(work["doi"]) not in dois and (not work["title"] or squash(work["title"]) not in titles)
              and (citing is None or citing in work["cited_by"])]
    return sorted(wanted, key=lambda work: (-len(work["cited_by"]), work["doi"]))


def joined(listed: set[tuple[str, str]], text: dict[tuple[str, str], int], said: list[dict], known: set[str]) -> tuple[list[dict], list[dict]]:
    """(the links shown, the found links hidden by hand), of papers in `known`.

    listed: pairs (from, to) the registry's lists give; text: {pair: page} found in the text; said: a person's or an agent's
    word on a pair, {from, to, shown, label, author}: a link of their own, a word on a found one, or (not shown) a found one to hide."""
    links: dict[tuple[str, str], dict] = {}
    for pair in sorted(listed | set(text)):
        links[pair] = {"from": pair[0], "to": pair[1], "by": "list" if pair in listed else "text", "page": text.get(pair), "label": ""}
    hidden = []
    for each in said:
        pair = (each["from"], each["to"])
        if not each["shown"]:
            if pair in links and known.issuperset(pair):
                hidden.append(links[pair])
            links.pop(pair, None)
        elif pair in links:
            links[pair]["label"] = each["label"]
        else:
            links[pair] = {"from": pair[0], "to": pair[1], "by": "hand", "page": None, "label": each["label"], "author": each["author"]}
    return [link for pair, link in links.items() if known.issuperset(pair)], hidden
