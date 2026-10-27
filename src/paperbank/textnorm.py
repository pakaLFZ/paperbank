"""Text normalisation for matching, with a map from each output character to its source offset.

Matching folds case, Unicode compatibility forms (ligatures), dash and minus variants,
soft hyphens, hyphenated line breaks and runs of whitespace. The map lets a match found
in normalised text be reported as a span of the original page text.
"""

from __future__ import annotations

import unicodedata

DASHES = "‐‑‒–—―−﹣－"
DROPPED = "­​‌‍﻿"
QUOTES = {"‘": "'", "’": "'", "“": '"', "”": '"', "´": "'"}


def normalise_with_map(text: str) -> tuple[str, list[int]]:
    out: list[str] = []
    origin: list[int] = []
    i = 0
    n = len(text)
    while i < n:
        ch = text[i]
        if ch in DROPPED:
            i += 1
            continue
        if ch in "-" + DASHES and i + 1 < n and text[i + 1] == "\n" and out and out[-1].isalpha():
            i += 2
            while i < n and text[i] in " \t":
                i += 1
            continue
        if ch.isspace():
            if out and out[-1] != " ":
                out.append(" ")
                origin.append(i)
            i += 1
            continue
        if ch in DASHES:
            folded = "-"
        elif ch in QUOTES:
            folded = QUOTES[ch]
        else:
            folded = unicodedata.normalize("NFKC", ch).lower()
        for part in folded:
            if part.isspace():
                if out and out[-1] != " ":
                    out.append(" ")
                    origin.append(i)
                continue
            out.append(part)
            origin.append(i)
        i += 1
    while out and out[-1] == " ":
        out.pop()
        origin.pop()
    return "".join(out), origin


def normalise(text: str) -> str:
    return normalise_with_map(text)[0]


def words(text: str) -> list[str]:
    cleaned = "".join(c if c.isalnum() else " " for c in normalise(text))
    return cleaned.split()
