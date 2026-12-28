"""paperbank viewing | invite | invitations: an agent sees where the reader is, and asks them to look somewhere.

  viewing                                    the paper and page open in the reader, and the words selected there
  invite <paper id> ['sentence'] [--page N] [--text 'why'] [--as NAME] [--wait] [--timeout S]
                                             a notification in the reader; Show me scrolls there and lights the sentence up
  invitations [--pending]                    every invitation with its answer: pending, followed or declined
"""

from __future__ import annotations

import time
from datetime import datetime

from .. import index as index_mod
from .. import pdftext
from ..identity import resolve_prefix
from ..notes import attention, routes
from ..refusal import Refusal
from .library import open_store
from .notes import agent_name, locate


def summary(conn, paper: str | None) -> dict | None:
    if not paper:
        return None
    rows = routes.paper_rows(conn, "id = ?", (paper,))
    if not rows:
        return None
    return {"id": paper, "label": rows[0]["label"], "title": rows[0]["title"]}


def cmd_viewing(args) -> dict:
    cfg, store = open_store()
    notes = routes.notes_for(store)
    conn = index_mod.connect(store.index_path, readonly=True)
    try:
        seen = attention.viewing(notes)
        if not seen or not seen["paper"]:
            return {"open": False, "at": seen["at"] if seen else None}
        age = (datetime.now().astimezone() - datetime.fromisoformat(seen["at"])).total_seconds()
        return {
            "open": True,
            "paper": summary(conn, seen["paper"]) or {"id": seen["paper"]},
            "page": seen["page"],
            "selection": seen["selection"],
            "at": seen["at"],
            "seconds_ago": round(age, 1),
            "read": f"paperbank read {seen['paper'][:8]} --pages {(seen['selection'] or seen)['page']}",
        }
    finally:
        conn.close()
        notes.close()


def cmd_invite(args) -> dict:
    cfg, store = open_store()
    notes = routes.notes_for(store)
    conn = index_mod.connect(store.index_path, readonly=True)
    try:
        ids = [r[0] for r in conn.execute("SELECT id FROM papers")]
        paper = resolve_prefix(args.paper, ids)
        author = agent_name(args, f"paperbank invite {paper[:8]} 'sentence' --as Claude") if args.as_ else "Claude"
        if args.sentence:
            pdftext.require("pymupdf")
            spot = locate(store, paper, [args.sentence], args.page, "paperbank invite")[0]
        else:
            pages = conn.execute("SELECT total_pages FROM papers WHERE id = ?", (paper,)).fetchone()[0]
            if args.page is None or args.page < 1 or (pages and args.page > pages):
                raise Refusal("bad_page", f"--page from 1 to {pages or 'the last page'}, or a sentence to show",
                              f"paperbank invite {paper[:8]} --page 1  or  paperbank invite {paper[:8]} 'sentence'")
            spot = {"page": args.page, "rects": [], "quote": ""}
        made = attention.invite(notes, paper, spot["page"], spot["rects"], spot["quote"], args.text or "", author)
        made["paper_summary"] = summary(conn, paper)
        if not args.wait:
            made["next"] = "paperbank invitations --pending  (or invite again with --wait to block until the reader answers)"
            return made
        deadline = time.monotonic() + args.timeout
        while time.monotonic() < deadline:
            made = attention.invitation(notes, made["id"])
            if made["status"] != "pending":
                return {"invitation": made["id"], "answer": made["status"]}
            time.sleep(0.5)
        return {"invitation": made["id"], "answer": "timeout"}
    finally:
        conn.close()
        notes.close()


def cmd_invitations(args) -> dict:
    cfg, store = open_store()
    notes = routes.notes_for(store)
    try:
        found = attention.invitations(notes, pending=args.pending)
        return {"count": len(found), "invitations": found}
    finally:
        notes.close()


def add_parser(sub) -> None:
    s = sub.add_parser("viewing", help="the paper and page open in the reader, and the words the user selected there")
    s.set_defaults(run=cmd_viewing)

    s = sub.add_parser("invite", help="ask the user, by a notification in the reader, to look at a sentence or a page; Show me scrolls there and lights it up")
    s.add_argument("paper", help="the paper's library id (or its first characters)")
    s.add_argument("sentence", nargs="?", help="a sentence copied from `paperbank read`; without one, --page is needed")
    s.add_argument("--page", type=int, help="the page to show, or the page to look for the sentence on")
    s.add_argument("--text", help="why the user should look, shown in the notification")
    s.add_argument("--as", dest="as_", help="who invites, shown in the notification (default Claude)")
    s.add_argument("--wait", action="store_true", help="block until the user answers; prints followed, declined or timeout")
    s.add_argument("--timeout", type=float, default=300.0, help="--wait: seconds to wait (default 300)")
    s.set_defaults(run=cmd_invite)

    s = sub.add_parser("invitations", help="every invitation sent to the reader, with its answer")
    s.add_argument("--pending", action="store_true", help="only those not yet answered")
    s.set_defaults(run=cmd_invitations)
