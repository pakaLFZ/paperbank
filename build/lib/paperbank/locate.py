"""Find a quote on a page and return its span in the original page text."""

from __future__ import annotations

from difflib import SequenceMatcher

from .textnorm import normalise, normalise_with_map

ANCHORS = 6


def _span(origin: list[int], start: int, end: int, text_len: int) -> tuple[int, int]:
    first = origin[start]
    last = origin[end - 1] + 1 if end - 1 < len(origin) else text_len
    return first, last


def locate(quote: str, page: str, fuzzy_min: float) -> dict | None:
    """Return {"start", "end", "check"} for the quote in page, or None when it is not there.

    "check" is "exact" for a substring of the normalised page and "fuzzy:<ratio>" for the
    best window whose similarity reaches fuzzy_min.
    """
    needle = normalise(quote)
    if len(needle) < 8:
        return None
    hay, origin = normalise_with_map(page)
    at = hay.find(needle)
    if at >= 0:
        start, end = _span(origin, at, at + len(needle), len(page))
        return {"start": start, "end": end, "check": "exact"}
    matcher = SequenceMatcher(None, hay, needle, autojunk=False)
    blocks = sorted(matcher.get_matching_blocks(), key=lambda b: -b.size)[:ANCHORS]
    best: tuple[float, int, int] | None = None
    for block in blocks:
        if block.size < 4:
            continue
        lo = max(0, block.a - block.b)
        for width in (len(needle), int(len(needle) * 1.1)):
            window = hay[lo : lo + width]
            ratio = SequenceMatcher(None, window, needle, autojunk=False).ratio()
            if best is None or ratio > best[0]:
                best = (ratio, lo, min(len(hay), lo + width))
    if best is None or best[0] < fuzzy_min:
        return None
    start, end = _span(origin, best[1], best[2], len(page))
    return {"start": start, "end": end, "check": f"fuzzy:{best[0]:.3f}"}
