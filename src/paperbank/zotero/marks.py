"""Zotero's annotations and notes as paperbank notes (notes/shape.py), and back.

A Zotero position is in PDF user space, y up: {"pageIndex", "rects": [[x0, y0, x1, y1], ...]}, ink as {"paths": [[x, y, x, y, ...], ...], "width"}, words on the page with "fontSize". A paperbank anchor is in fractions of the page as the reader shows it, y down. pymupdf's matrices make the turn: user space to MuPDF's unrotated space (`transformation_matrix`), then to the shown page (`rotation_matrix`); the way back uses `derotation_matrix`.

A note made from a Zotero annotation or note keeps an id made from its Zotero key (`note_id`), so importing again adds nothing twice. An item's own notes, which stand on no page, become comments pinned at the top left of page 1.
"""

from __future__ import annotations

import hashlib
import html as html_mod
import re

KIND_OF_TYPE = {
    1: "highlight",
    2: "note",
    3: "region",
    4: "ink",
    5: "underline",
    6: "text",
}
ZOTERO_YELLOW = "#ffd400"
ITEM_NOTE_COLOR = "#9a9a9a"
ITEM_NOTE_POINT = [0.04, 0.03]
COLOR = re.compile(r"^#[0-9a-fA-F]{6}$")


def note_id(library: int, key: str) -> str:
    return hashlib.sha256(f"zotero:{library}:{key}".encode()).hexdigest()[:12]


def text_of(html: str) -> str:
    """Zotero's rich text (a note's or a comment's HTML) as the reader's Markdown: paragraphs, lists, bold and italic kept, other markup dropped."""
    text = re.sub(r"(?i)<br\s*/?>", "\n", html or "")
    text = re.sub(r"(?i)</(p|div|h[1-6]|blockquote|pre|tr)>", "\n\n", text)
    text = re.sub(r"(?i)<li[^>]*>", "- ", text)
    text = re.sub(r"(?i)</li>", "\n", text)
    text = re.sub(r"(?i)</?(b|strong)>", "**", text)
    text = re.sub(r"(?i)</?(i|em)>", "*", text)
    text = html_mod.unescape(re.sub(r"<[^>]+>", "", text))
    text = re.sub(r"[ \t]+\n", "\n", text)
    return re.sub(r"\n{3,}", "\n\n", text).strip()


def clamp(value: float) -> float:
    return round(min(1.0, max(0.0, value)), 5)


def shown(page, x: float, y: float) -> list[float]:
    import pymupdf

    point = pymupdf.Point(x, y) * page.transformation_matrix * page.rotation_matrix
    return [clamp(point.x / page.rect.width), clamp(point.y / page.rect.height)]


def shown_box(page, rect: list[float]) -> list[float]:
    a = shown(page, rect[0], rect[1])
    b = shown(page, rect[2], rect[3])
    return [min(a[0], b[0]), min(a[1], b[1]), max(a[0], b[0]), max(a[1], b[1])]


def anchor_of(page, kind: str, position: dict) -> dict | None:
    rects = position.get("rects") or []
    if kind in ("highlight", "underline"):
        boxes = []
        for rect in rects:
            boxes.append(shown_box(page, rect))
        return {"rects": boxes} if boxes else None
    if kind == "region" and rects:
        return {"box": shown_box(page, rects[0])}
    if kind == "text" and rects:
        return {"box": shown_box(page, rects[0]), "size": clamp(float(position.get("fontSize") or 12) / page.rect.height)}
    if kind == "note" and rects:
        box = shown_box(page, rects[0])
        return {"point": [box[0], box[1]]}
    if kind == "ink":
        paths = []
        for flat in position.get("paths") or []:
            path = []
            for n in range(0, len(flat) - 1, 2):
                path.append(shown(page, flat[n], flat[n + 1]))
            if path:
                paths.append(path)
        if paths:
            return {"paths": paths, "width": clamp(float(position.get("width") or 2) / page.rect.width)}
    return None


def from_zotero(document, paper: str, library: int, found: dict) -> tuple[list[dict], list[str]]:
    """The paperbank notes of one Zotero attachment (its annotations and its item's notes) on its open pymupdf document, and why any were left out."""
    notes = []
    problems = []
    for annotation in found["annotations"]:
        kind = KIND_OF_TYPE.get(annotation["type"])
        index = annotation["position"].get("pageIndex")
        if annotation["external"]:
            problems.append("already in the PDF itself")
            continue
        if kind is None or not isinstance(index, int) or not 0 <= index < document.page_count:
            problems.append("an annotation paperbank cannot place")
            continue
        anchor = anchor_of(document[index], kind, annotation["position"])
        if anchor is None:
            problems.append("an annotation with no position")
            continue
        color = annotation["color"] if COLOR.match(annotation["color"] or "") else ZOTERO_YELLOW
        notes.append({
            "id": note_id(library, annotation["key"]),
            "paper": paper,
            "page": index + 1,
            "kind": kind,
            "anchor": anchor,
            "color": color,
            "quote": annotation["text"],
            "body": text_of(annotation["comment"]),
            "tags": annotation["tags"],
        })
    for note in found["notes"]:
        body = text_of(note["html"])
        if not body:
            continue
        notes.append({
            "id": note_id(library, note["key"]),
            "paper": paper,
            "page": 1,
            "kind": "note",
            "anchor": {"point": ITEM_NOTE_POINT},
            "color": ITEM_NOTE_COLOR,
            "quote": "",
            "body": body,
            "tags": [],
        })
    return notes, problems


def shown_to_pdf(page, x: float, y: float):
    """A point given in fractions of the shown page, in MuPDF's unrotated space, where pymupdf's annotation methods take it."""
    import pymupdf

    return pymupdf.Point(x * page.rect.width, y * page.rect.height) * page.derotation_matrix
