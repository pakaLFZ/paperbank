"""Where a quoted sentence sits among a page's words, and the highlight rectangles that cover it. Values in, values out.

A word is (x0, y0, x1, y1, text, block, line) in PDF points, as pymupdf's `page.get_text("words")` gives it. Matching keeps only letters and digits after textnorm's folding (case, ligatures, quote marks), so spacing, hyphenated line breaks, punctuation and subscripts split off as their own words do not stop a sentence copied from `paperbank read` being found.
"""

from __future__ import annotations

from ..textnorm import normalise

TOUCHING = 0.15


def letters(text: str) -> str:
    kept = []
    for ch in normalise(text):
        if ch.isalnum():
            kept.append(ch)
    return "".join(kept)


def occurrences(quote: str, words: list) -> list[list[int]]:
    """Each place the quote appears, as the indices of the words it covers, in reading order."""
    target = letters(quote)
    if not target:
        return []
    page = []
    owner = []
    for index, word in enumerate(words):
        for ch in letters(word[4]):
            page.append(ch)
            owner.append(index)
    text = "".join(page)
    found = []
    start = text.find(target)
    while start != -1:
        covered = []
        for index in owner[start:start + len(target)]:
            if not covered or covered[-1] != index:
                covered.append(index)
        found.append(covered)
        start = text.find(target, start + 1)
    return found


def line_rects(words: list, covered: list[int], width: float, height: float) -> list[list[float]]:
    """One rectangle per text line the words sit on, as fractions of the page (origin top left)."""
    boxes: dict[tuple, list[float]] = {}
    for index in covered:
        x0, y0, x1, y1, _, block, line = words[index][:7]
        key = (block, line)
        if key not in boxes:
            boxes[key] = [x0, y0, x1, y1]
            continue
        box = boxes[key]
        boxes[key] = [min(box[0], x0), min(box[1], y0), max(box[2], x1), max(box[3], y1)]
    rects = []
    for x0, y0, x1, y1 in boxes.values():
        rects.append([round(x0 / width, 5), round(y0 / height, 5), round(x1 / width, 5), round(y1 / height, 5)])
    return rects


def matched_text(words: list, covered: list[int]) -> str:
    """The covered words as the reader quotes a selection: a word broken by a hyphen at a line's end is made whole ("dom-" "inant" to "dominant"; before a capital the hyphen stays, "Al-" "Cu" to "Al-Cu"), pieces of one word that touch on a line are kept together ("CO" "2" to "CO2"), other words are spaced."""
    text = ""
    previous = None
    for index in covered:
        word = words[index]
        piece = word[4]
        if previous is None:
            text = piece
        elif (previous[5], previous[6]) != (word[5], word[6]) and text[-1:] in ("-", "\u00ad") and text[-2:-1].isalpha():
            text = (text[:-1] if piece[:1].islower() else text) + piece
        elif (previous[5], previous[6]) == (word[5], word[6]) and word[0] - previous[2] < TOUCHING * (previous[3] - previous[1]):
            text += piece
        else:
            text += " " + piece
        previous = word
    return text
