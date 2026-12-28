"""Page-tagged text and byte-bounded page reads.

`pages.txt` puts a `[p. N]` line before page N. A read returns whole pages until the
byte budget is reached; a single page larger than the budget is served in parts, and
every response names the position to continue from, so a reader can always reach the end.
"""

from __future__ import annotations

import re

from .refusal import Refusal

TAG = re.compile(r"^\[p\. (\d+)\]$", re.MULTILINE)


def tag(pages: list[str]) -> str:
    return "".join(f"[p. {n}]\n{text.rstrip()}\n" for n, text in enumerate(pages, start=1))


def untag(text: str) -> list[str]:
    marks = list(TAG.finditer(text))
    pages = []
    for i, mark in enumerate(marks):
        end = marks[i + 1].start() if i + 1 < len(marks) else len(text)
        pages.append(text[mark.end() + 1 : end].rstrip("\n"))
    return pages


def parse_position(spec: str, total: int) -> tuple[int, int, int]:
    """'3-5' -> (3, 5, 0); '7' -> (7, 7, 0); '7:2' -> (7, 7, 2), the second part of page 7."""
    m = re.fullmatch(r"(\d+)(?::(\d+))?(?:-(\d+))?", spec.strip())
    if not m:
        raise Refusal("bad_pages", "a page range like 3-5, a page like 7, or a continuation like 7:2",
                      "paperbank read <id> --pages 1-3", given=spec)
    start = int(m.group(1))
    part = int(m.group(2) or 0)
    end = int(m.group(3) or start)
    if not 1 <= start <= end <= total:
        raise Refusal("bad_pages", f"pages within 1-{total}", f"paperbank read <id> --pages 1-{min(total, 3)}",
                      given=spec)
    return start, end, part


def _parts(text: str, budget: int) -> list[str]:
    data = text.encode()
    if len(data) <= budget:
        return [text]
    out, start = [], 0
    while start < len(data):
        stop = min(len(data), start + budget)
        while stop < len(data) and (data[stop] & 0xC0) == 0x80:
            stop -= 1
        cut = data.rfind(b"\n", start, stop)
        if cut <= start or stop == len(data):
            cut = stop
        out.append(data[start:cut].decode())
        start = cut
    return out


def read(pages: list[str], spec: str, budget: int) -> dict:
    total = len(pages)
    start, end, part = parse_position(spec, total)
    served: list[dict] = []
    used = 0
    page = start
    while page <= end:
        parts = _parts(pages[page - 1], budget)
        if part or len(parts) > 1:
            index = max(part, 1)
            chunk = parts[index - 1]
            if served and used + len(chunk.encode()) > budget:
                break
            served.append({"page": page, "part": f"{index}/{len(parts)}", "text": chunk})
            used += len(chunk.encode())
            if index < len(parts):
                return {"total_pages": total, "pages": served, "next": f"{page}:{index + 1}"}
            part = 0
            page += 1
            continue
        size = len(parts[0].encode())
        if served and used + size > budget:
            break
        served.append({"page": page, "text": parts[0]})
        used += size
        page += 1
    following = page if page <= end else end + 1
    nxt = f"{following}-{total}" if following <= total else None
    return {"total_pages": total, "pages": served, "next": nxt}
