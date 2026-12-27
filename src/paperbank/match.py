"""Decisions on page text: title confirmation, Supporting Information, manuscripts, duplicates, long documents."""

from __future__ import annotations

import re

from .textnorm import normalise, words

STOP = {"the", "and", "for", "with", "from", "into", "via", "its", "are", "was", "this", "that", "of", "in", "on", "a", "an", "to", "by", "at", "as"}


def title_match(title: str, page_text: str) -> float:
    """Share of the title's content words that appear in the page text."""
    title_words = [w for w in words(re.sub(r"<[^>]+>", " ", title)) if w not in STOP and len(w) > 1]
    if not title_words:
        return 0.0
    page_words = set(words(page_text))
    return sum(w in page_words for w in title_words) / len(title_words)


def title_together(title: str, page_text: str) -> float:
    """Share of the title's words that stand together and in order on the page, at the place where most do.

    The words of a short or common title are found scattered over almost any page, which `title_match` counts as a match; a page that carries the title prints it as one line. A few words may be missing or lie between, since extraction breaks words and splits formulas.
    """
    title_words = words(re.sub(r"<[^>]+>", " ", title))
    if not title_words:
        return 0.0
    page_words = words(page_text)
    window = len(title_words) + max(3, len(title_words) // 2)
    openings = set(title_words[:4])
    best = 0
    for start, word in enumerate(page_words):
        if word not in openings:
            continue
        near = page_words[max(0, start - 3):start + window]
        at = 0
        found = 0
        for title_word in title_words:
            if title_word in near[at:]:
                at = near.index(title_word, at) + 1
                found += 1
        best = max(best, found)
    return best / len(title_words)


def title_found(title: str, page_text: str, together_min: float, words_min: int) -> bool:
    """Whether a page carries a title that a registry search proposed, with nothing else to tie the two."""
    content_words = [w for w in words(re.sub(r"<[^>]+>", " ", title)) if w not in STOP and len(w) > 1]
    return len(content_words) >= words_min and title_together(title, page_text) >= together_min


def without_related_blocks(page_text: str, patterns: list[str]) -> str:
    """The page cut at the first line that heads a publisher's related-articles box ("You may also like"); that box runs to the end of the cover page and names other papers' titles and DOIs."""
    lines = page_text.split("\n")
    for number, line in enumerate(lines):
        folded = normalise(line)
        for pattern in patterns:
            if re.search(pattern, folded):
                return "\n".join(lines[:number])
    return page_text


def has_marker(page_text: str, patterns: list[str]) -> str | None:
    head = normalise(page_text[:4000])
    for pattern in patterns:
        if re.search(pattern, head):
            return pattern
    return None


def supplement_marker(page_text: str, raw_page: str, policy: dict) -> str | None:
    """The pattern that marks page 1 as a supplement: a policy `si_patterns` match at the very start of the page, or a `si_line_patterns` match at the start of any of its first `si_line_window` lines in either the engine's text or the raw text, since an engine may move the "Supplementary Materials for" title below a contents box."""
    found = has_marker(page_text, policy["si_patterns"])
    if found:
        return found
    for text in (page_text, raw_page):
        for line in text.split("\n")[:policy["si_line_window"]]:
            folded = normalise(line)
            for pattern in policy["si_line_patterns"]:
                if re.search(pattern, folded):
                    return pattern
    return None


def supplement_filename(source_name: str, policy: dict) -> str | None:
    """The policy `si_filename_patterns` match in a file name (`_sm`, `_si_001`, `MOESM1_ESM`, `-sup-0001`), or None."""
    name = (source_name or "").lower()
    for pattern in policy["si_filename_patterns"]:
        if re.search(pattern, name):
            return pattern
    return None


def duplicate_action(
    *,
    incoming_manuscript: bool,
    existing_manuscript: bool,
    policy_dedupe: dict,
) -> dict:
    """What to do when a confirmed DOI already belongs to a paper in the library."""
    if incoming_manuscript and not existing_manuscript:
        return {"action": "delete-incoming", "reason": "manuscript-of-existing-publisher-version"}
    if existing_manuscript and not incoming_manuscript:
        return {"action": "replace-existing", "reason": "publisher-version-replaces-manuscript"}
    action = policy_dedupe.get("confirmed_doi", "review")
    if action == "delete":
        return {"action": "delete-incoming", "reason": "confirmed-doi-duplicate"}
    return {"action": "review", "reason": "doi-duplicate-policy-review"}


def registry_pages(item: dict) -> int | None:
    """Page count of a registry record: its `number-of-pages`, or the length of a `page` range like 580-592."""
    stated = str(item.get("number-of-pages") or "").strip()
    if stated.isdigit():
        return int(stated)
    span = re.fullmatch(r"\s*(\d+)\s*[-‐–—]\s*(\d+)\s*", str(item.get("page") or ""))
    if span and int(span.group(2)) >= int(span.group(1)):
        return int(span.group(2)) - int(span.group(1)) + 1
    return None


def long_document_doubt(pages: list[str], item: dict, policy: dict) -> dict | None:
    """Why a PDF of at least `long_document_pages` pages should not be filed under this registry record, or None.

    A software manual or a thesis prints the DOI and title of the paper it asks readers to cite. Such a PDF is far longer than that paper's registry record (`registry_pages_ratio_max`), or carries the record's DOI only on pages that tell the reader how to cite (`cite_page_patterns`)."""
    if len(pages) < policy["long_document_pages"]:
        return None
    expected = registry_pages(item)
    if expected and len(pages) > expected * policy["registry_pages_ratio_max"]:
        return {"reason": "page_count_mismatch", "pdf_pages": len(pages), "registry_pages": expected}
    doi = normalise(item.get("DOI") or "")
    if not doi:
        return None
    doi_pages = []
    for number, text in enumerate(pages, start=1):
        if doi in normalise(text):
            doi_pages.append(number)
    if not doi_pages:
        return None
    for number in doi_pages:
        page = normalise(pages[number - 1])
        if not any(re.search(pattern, page) for pattern in policy["cite_page_patterns"]):
            return None
    return {"reason": "doi_only_on_citation_page", "pdf_pages": len(pages), "doi_pages": doi_pages}
