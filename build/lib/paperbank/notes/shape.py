"""What a note is: its kinds, its anchor on the page, and the reference it carries. Values in, values out.

Every coordinate is a fraction of the page (x of its width, y of its height, origin at the top left), so a note
draws at any zoom and exports to any page size. A note never changes the PDF: its id is the sha256 of the bytes.

  highlight, underline   {"rects": [[x0, y0, x1, y1], ...]}            over the selected text, with its quote
  region                 {"box": [x0, y0, x1, y1]}                      an area: a figure, an equation, a table
  ink                    {"paths": [[[x, y], ...], ...], "width": w}    pen strokes
  text                   {"box": [x0, y0, x1, y1], "size": s}           words written on the page itself
  note                   {"point": [x, y], "box"?: [x0, y0, x1, y1]}    a comment pinned at a spot; box once reshaped
"""

from __future__ import annotations

import re

from ..refusal import Refusal

KINDS = ("highlight", "underline", "region", "ink", "text", "note")
ANCHOR_KEYS = {
    "highlight": "rects",
    "underline": "rects",
    "region": "box",
    "ink": "paths",
    "text": "box",
    "note": "point",
}
COLOR = re.compile(r"^#[0-9a-fA-F]{6}$")
NOTE_ID = re.compile(r"^[0-9a-f]{12}$")
EDITABLE = ("body", "color", "tags", "anchor", "quote")
FIX = "POST /api/notes with {paper, page, kind, anchor, color?, quote?, body?, tags?, id?}; see the module docstring"


def _fraction(value: object) -> bool:
    return isinstance(value, (int, float)) and -0.01 <= value <= 1.01


def _box(value: object) -> bool:
    return isinstance(value, list) and len(value) == 4 and all(_fraction(v) for v in value)


def anchor_ok(kind: str, anchor: object) -> bool:
    if not isinstance(anchor, dict):
        return False
    if kind in ("highlight", "underline"):
        rects = anchor.get("rects")
        return isinstance(rects, list) and len(rects) > 0 and all(_box(r) for r in rects)
    if kind in ("region", "text"):
        return _box(anchor.get("box"))
    if kind == "ink":
        paths = anchor.get("paths")
        if not isinstance(paths, list) or not paths:
            return False
        for path in paths:
            if not isinstance(path, list) or not path:
                return False
            for point in path:
                if not (isinstance(point, list) and len(point) == 2 and all(_fraction(v) for v in point)):
                    return False
        return True
    point = anchor.get("point")
    return isinstance(point, list) and len(point) == 2 and all(_fraction(v) for v in point)


def tags_of(value: object) -> list[str]:
    if value is None:
        return []
    if not isinstance(value, list) or not all(isinstance(t, str) for t in value):
        raise Refusal("bad_note", "tags as a list of words", FIX)
    tags = []
    for tag in value:
        word = re.sub(r"[^\w-]+", "-", tag.strip().lower()).strip("-")
        if word and word not in tags:
            tags.append(word)
    return tags


def given_id(value: object) -> str | None:
    """The id a reader made for its new note before sending it (12 hex digits), or None when it made none."""
    if value is None:
        return None
    if not isinstance(value, str) or not NOTE_ID.match(value):
        raise Refusal("bad_note", "id as 12 lowercase hex digits, or no id", FIX, given=value)
    return value


def check_new(data: dict) -> dict:
    """The stored fields of a new note, or a refusal naming the field that is wrong."""
    kind = data.get("kind")
    if kind not in KINDS:
        raise Refusal("bad_note", f"kind, one of {', '.join(KINDS)}", FIX, given=kind)
    page = data.get("page")
    if not isinstance(page, int) or page < 1:
        raise Refusal("bad_note", "page, a page number from 1", FIX, given=page)
    if not isinstance(data.get("paper"), str) or not data["paper"]:
        raise Refusal("bad_note", "paper, the library id", FIX)
    if not anchor_ok(kind, data.get("anchor")):
        raise Refusal("bad_note", f"anchor with '{ANCHOR_KEYS[kind]}' for a {kind} note", FIX)
    color = data.get("color") or "#f5d90a"
    if not COLOR.match(color):
        raise Refusal("bad_note", "color as #rrggbb", FIX, given=color)
    return {
        "paper": data["paper"],
        "page": page,
        "kind": kind,
        "anchor": data["anchor"],
        "color": color.lower(),
        "quote": str(data.get("quote") or "").strip(),
        "body": str(data.get("body") or ""),
        "tags": tags_of(data.get("tags")),
    }


def check_changes(kind: str, data: dict) -> dict:
    changes = {}
    for key in EDITABLE:
        if key not in data:
            continue
        value = data[key]
        if key == "color" and not (isinstance(value, str) and COLOR.match(value)):
            raise Refusal("bad_note", "color as #rrggbb", FIX, given=value)
        if key == "anchor" and not anchor_ok(kind, value):
            raise Refusal("bad_note", f"anchor with '{ANCHOR_KEYS[kind]}' for a {kind} note", FIX)
        if key == "tags":
            value = tags_of(value)
        if key in ("body", "quote"):
            value = str(value or "")
        if key == "color":
            value = value.lower()
        changes[key] = value
    return changes


def family_names(authors: str | None) -> list[str]:
    names = []
    for person in (authors or "").split(";"):
        person = person.strip()
        if not person:
            continue
        names.append(person.split(",")[0].strip() if "," in person else person.split()[-1])
    return names


def cite_label(authors: str | None, year: int | None) -> str:
    """'Peksa 2015', 'Peksa & Lang 2015', 'Peksa et al. 2015'."""
    names = family_names(authors)
    if not names:
        who = "Anon."
    elif len(names) == 1:
        who = names[0]
    elif len(names) == 2:
        who = f"{names[0]} & {names[1]}"
    else:
        who = f"{names[0]} et al."
    return f"{who} {year}" if year else who


def search_terms(text: str) -> str | None:
    """Free text to an FTS5 query: every word must appear, the last one as a prefix so typing narrows at once."""
    words = []
    for word in re.findall(r"[\w][\w.'-]*", text):
        words.append('"' + word.replace('"', '""') + '"')
    if not words:
        return None
    words[-1] = words[-1] + "*"
    return " ".join(words)
