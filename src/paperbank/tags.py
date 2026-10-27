"""Tags are lower-case kebab-case; a proposed tag joins the vocabulary once enough papers use it."""

from __future__ import annotations

import re

from .csl import ascii_fold


def normalise(tag: str) -> str:
    return re.sub(r"-+", "-", re.sub(r"[^a-z0-9]+", "-", ascii_fold(tag).lower())).strip("-")


def split_controlled(tags: list[str], vocabulary: list[str]) -> tuple[list[str], list[str]]:
    known, other = [], []
    for tag in (normalise(t) for t in tags):
        if not tag:
            continue
        bucket = known if tag in vocabulary else other
        if tag not in bucket:
            bucket.append(tag)
    return known, other


def promotable(proposed_counts: dict[str, int], vocabulary: list[str], min_uses: int) -> list[str]:
    return sorted(t for t, n in proposed_counts.items() if n >= min_uses and t not in vocabulary)
