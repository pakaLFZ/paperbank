"""What a citation points to, from the words of its reference entry: the entry's label and DOI, the registry reference it is, the library paper it names, and whether it is a reference at all. Values in, values out."""

from __future__ import annotations

import functools
import re

from . import doi as doi_mod
from .match import STOP
from .textnorm import words

LABEL = re.compile(r"^\s*(?:\[([^\]\n]{1,40})\]|\(?(\d{1,3})[.)]?(?=\s))\s*")
NOT_A_REFERENCE = re.compile(r"^\s*(?:fig(?:ure)?s?\b|tab(?:le)?s?\b|eq(?:uation)?s?\b|sec(?:tion)?s?\b|algorithm|appendix|extended data|supplementary|\d+(?:\.\d+)+\s)", re.IGNORECASE)
YEAR = re.compile(r"(?<!\d)(1[5-9]\d\d|20\d\d)(?!\d)")
ARXIV = re.compile(r"(?:\barxiv[:\s]*|\babs/)(\d{4}\.\d{4,5})", re.IGNORECASE)
DOI_BROKEN = re.compile(r"(10\.\d{4,9}/\S*?[-./_:;()])[ \t]*\n\s*(?=\S)")
HYPHEN_BREAK = re.compile(r"(?<=[^\W\d_])[-\u00ad]\n(?=[a-z])")


def entry(text: str) -> tuple[str | None, str]:
    """The printed label ("12", "VSP+17") and the entry's words, line breaks and hyphen breaks joined."""
    joined = " ".join(HYPHEN_BREAK.sub("", text).split())
    found = LABEL.match(joined)
    if not found:
        return None, joined
    return found.group(1) or found.group(2), joined[found.end():]


def number(label: str | None) -> int | None:
    return int(label) if label and label.isdigit() else None


def printed_doi(text: str) -> str | None:
    """The first DOI printed in the entry, or the DOI form of the first arXiv number printed in it."""
    found = doi_mod.candidates(DOI_BROKEN.sub(r"\1", text))
    if found:
        return found[0]
    arxiv = ARXIV.search(text)
    return f"10.48550/arxiv.{arxiv.group(1)}" if arxiv else None


def years(text: str) -> list[int]:
    found = []
    for match in YEAR.finditer(text):
        found.append(int(match.group(1)))
    return found


def content_words(text: str) -> set[str]:
    found = set()
    for word in words(text):
        if word not in STOP and len(word) > 1:
            found.add(word)
    return found


def registry_text(reference: dict) -> str:
    """A registry reference in words: its `unstructured` text, or its author, title, journal, volume, first page and year put together."""
    if reference.get("unstructured"):
        return " ".join(str(reference["unstructured"]).split())
    parts = []
    for key in ("author", "article-title", "volume-title", "journal-title", "series-title"):
        if reference.get(key):
            parts.append(str(reference[key]).strip())
    numbers = []
    for key in ("volume", "first-page"):
        if reference.get(key):
            numbers.append(str(reference[key]))
    if numbers and parts:
        parts[-1] = f"{parts[-1]} {', '.join(numbers)}"
    elif numbers:
        parts.append(", ".join(numbers))
    text = ""
    for part in parts:
        if text:
            text += " " if text[-1] in "?!." else ". "
        text += part
    if reference.get("year"):
        text = f"{text} ({reference['year']})" if text else str(reference["year"])
    return text if not text or text.endswith(".") else f"{text}."


def reference_title(reference: dict) -> str:
    return str(reference.get("article-title") or reference.get("volume-title") or "")


def agrees(text: str, reference: dict, title_words_min: int) -> bool:
    """Whether a registry reference is this entry: the same year, the same first author's surname, or `title_words_min` title words in common."""
    theirs = registry_text(reference)
    printed = set(words(text))
    if set(years(str(reference.get("year") or theirs))) & set(years(text)):
        return True
    author = words(str(reference.get("author") or ""))
    surname = max(author, key=len) if author else (words(theirs) or [""])[0]
    if len(surname) > 1 and surname in printed:
        return True
    title = reference_title(reference) or theirs
    return len(content_words(title) & content_words(text)) >= title_words_min


def registry_reference(text: str, n: int | None, references: list[dict], match_words_min: int, title_words_min: int) -> dict | None:
    """The registry reference that is this entry: the one of its number when the two agree, otherwise the one sharing the most words with it, when it shares at least `match_words_min`."""
    if n is not None and 1 <= n <= len(references) and agrees(text, references[n - 1], title_words_min):
        return references[n - 1]
    mine = content_words(text)
    best, most = None, 0
    for reference in references:
        shared = len(mine & content_words(registry_text(reference)))
        if shared > most:
            best, most = reference, shared
    return best if most >= match_words_min else None


@functools.lru_cache(maxsize=50_000)
def title_key(title: str) -> str:
    return " ".join(words(re.sub(r"<[^>]+>", " ", title)))


def titled(text: str, also: str, papers: list[dict], title_words_min: int) -> dict | None:
    """The library paper whose whole title, of at least `title_words_min` words, is printed in the entry or is `also` (the registry reference's title), and whose year is the entry's when the entry prints one."""
    printed = f" {title_key(text)} "
    other = title_key(also)
    printed_years = set(years(text))
    for paper in papers:
        key = title_key(paper.get("title") or "")
        if len(key.split()) < title_words_min:
            continue
        if printed_years and paper.get("year") not in printed_years:
            continue
        if f" {key} " in printed or key == other:
            return paper
    return None


def is_reference(text: str, found: bool, this_year: int) -> bool:
    """A figure, table, equation or section is not a reference; an entry is one when its DOI, registry reference or library paper was found, or when it prints a year from 1500 to next year with at least two commas or full stops."""
    if NOT_A_REFERENCE.match(text):
        return False
    if found:
        return True
    dated = False
    for year in years(text):
        if year <= this_year + 1:
            dated = True
    return dated and len(re.findall(r"[,.]", text)) >= 2
