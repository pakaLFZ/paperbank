"""Where the reader is looking, and an agent's invitation to look somewhere else. Kept in notes.db beside the notes.

An agent can also take a desktop app somewhere (`paperbank open` with an app connected): a "navigate" event whose message is the reader's address, which every desktop app following the event stream goes to.

The reader posts the paper and page in view and the words selected there as they change; an agent reads them with `paperbank viewing`. An agent's invitation names a paper, a page and, when it points at a sentence, the rectangles that sentence covers (fractions of the page, as a highlight's). The reader shows it as a notification; Show me answers `followed` and takes the reader there, Not now answers `declined`.
"""

from __future__ import annotations

import json
import re
from urllib.parse import urlencode

from ..refusal import Refusal
from ..store import now
from . import shape
from .db import Notes, new_id

ANSWERS = ("followed", "declined")
NOTE_ID = re.compile(r"[0-9a-f]{12}")
FIX = "POST /api/viewing with {paper, page, selection: null | {page, quote, rects}}"


def set_viewing(notes: Notes, data: dict) -> dict | None:
    paper = data.get("paper")
    page = data.get("page")
    chosen = data.get("selection")
    if paper is not None and not isinstance(paper, str):
        raise Refusal("bad_viewing", "paper as a library id or null", FIX, given=paper)
    if page is not None and not (isinstance(page, int) and page >= 1):
        raise Refusal("bad_viewing", "page as a page number from 1 or null", FIX, given=page)
    if chosen is not None:
        good = isinstance(chosen, dict) and isinstance(chosen.get("page"), int) and isinstance(chosen.get("quote"), str)
        good = good and shape.anchor_ok("highlight", {"rects": chosen.get("rects")})
        if not good:
            raise Refusal("bad_viewing", "selection as {page, quote, rects} or null", FIX)
        chosen = {"page": chosen["page"], "quote": chosen["quote"], "rects": chosen["rects"]}
    with notes.conn:
        notes.conn.execute("INSERT OR REPLACE INTO viewing(id, paper, page, selection, at) VALUES (1, ?, ?, ?, ?)",
                           (paper, page, json.dumps(chosen) if chosen else None, now()))
    return viewing(notes)


def viewing(notes: Notes) -> dict | None:
    row = notes.conn.execute("SELECT * FROM viewing WHERE id = 1").fetchone()
    if row is None:
        return None
    return {
        "paper": row["paper"],
        "page": row["page"],
        "selection": json.loads(row["selection"]) if row["selection"] else None,
        "at": row["at"],
    }


def invite(notes: Notes, paper: str, page: int, rects: list, quote: str, text: str, author: str) -> dict:
    invitation_id = new_id()
    with notes.conn:
        notes.conn.execute(
            "INSERT INTO invitations(id, paper, page, rects, quote, text, author, created, status)"
            " VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending')",
            (invitation_id, paper, page, json.dumps(rects), quote, text, author, now()))
        notes._event("invite", invitation_id, author)
    return invitation(notes, invitation_id)


def invitation(notes: Notes, invitation_id: str) -> dict:
    row = notes.conn.execute("SELECT * FROM invitations WHERE id = ?", (invitation_id,)).fetchone()
    if row is None:
        raise Refusal("unknown_invitation", f"an invitation with id {invitation_id}", "paperbank invitations")
    found = dict(row)
    found["rects"] = json.loads(found["rects"])
    return found


def invitations(notes: Notes, pending: bool = False) -> list[dict]:
    where = "WHERE status = 'pending'" if pending else ""
    found = []
    for row in notes.conn.execute(f"SELECT id FROM invitations {where} ORDER BY created, id"):
        found.append(invitation(notes, row["id"]))
    return found


def answer(notes: Notes, invitation_id: str, choice: str, author: str) -> dict:
    """The first answer stands; an invitation answered in another window stays as it was answered there."""
    if choice not in ANSWERS:
        raise Refusal("bad_answer", f"answer, one of {', '.join(ANSWERS)}", "POST /api/invitations/<id> with {answer: followed}", given=choice)
    found = invitation(notes, invitation_id)
    if found["status"] != "pending":
        return found
    with notes.conn:
        notes.conn.execute("UPDATE invitations SET status = ?, answered = ? WHERE id = ?", (choice, now(), invitation_id))
        notes._event("answer", invitation_id, author)
    return invitation(notes, invitation_id)


def app_path(paper: str | None, page, note) -> str:
    """The reader's own address for a place: the Library, or a paper at a page and a note."""
    if not paper:
        return "/"
    if page is not None and not (isinstance(page, int) and page >= 1):
        raise Refusal("bad_navigate", "page as a page number from 1", "POST /api/navigate with {paper, page?, note?}", given=page)
    if note is not None and not (isinstance(note, str) and NOTE_ID.fullmatch(note)):
        raise Refusal("bad_navigate", "note as a note id (12 hex digits)", "paperbank notes search --paper <id>", given=note)
    query = urlencode({k: v for k, v in (("page", page), ("note", note)) if v is not None})
    return f"/read/{paper}" + (f"?{query}" if query else "")


def navigate(notes: Notes, path: str, author: str) -> dict:
    """Ask every desktop app following the event stream to go to `path`; the event's message is the path."""
    with notes.conn:
        notes._event("navigate", "", author, path)
    return {"path": path, "seq": notes.last_seq()}
