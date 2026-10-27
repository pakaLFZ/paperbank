"""Decisions on page-one text: title confirmation, Supporting Information, manuscripts, duplicates."""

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


def has_marker(page_text: str, patterns: list[str]) -> str | None:
    head = normalise(page_text[:4000])
    for pattern in patterns:
        if re.search(pattern, head):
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
