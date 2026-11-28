"""paperbank notes: what the reader marked and wrote in the reader, for agents.

  notes search ['words'] [--paper ID] [--tag T] [--color #rrggbb] [--kind K] [--commented] [--deleted] [--limit N]
  notes show <note id>                    the note, its reference and its whole thread
  notes reply <note id> 'text' [--as A]   a reply in the note's thread; the reader sees it at once
  notes watch [--once] [--after SEQ]      one JSON line per thing the reader did: note, edit, message, delete
  notes export <paper id>                 the paper's notes as Markdown, in page order, each with its reference
"""

from __future__ import annotations

import json
import sys
import time

from .. import index as index_mod
from ..identity import resolve_prefix
from ..notes import routes
from ..notes.db import READER, Notes
from ..notes.shape import KINDS
from ..refusal import Refusal
from .library import open_store

ACTIONS = ("search", "show", "reply", "watch", "export")


def watch_line(notes: Notes, event: dict) -> dict:
    note = notes.get(event["note"])
    text = note["body"]
    if event["kind"] == "message":
        for message in note["messages"]:
            if message["id"] == event["message"]:
                text = message["body"]
    text = " ".join(text.split())
    return {
        "seq": event["seq"],
        "at": event["at"],
        "kind": event["kind"],
        "note": note["id"],
        "paper": note["paper"],
        "page": note["page"],
        "quote": note["quote"][:200],
        "text": text[:200] + ("..." if len(text) > 200 else ""),
        "read": f"paperbank notes show {note['id']}",
    }


def watch(notes: Notes, after: int | None, once: bool) -> dict:
    """Prints JSON lines itself, then returns the envelope's data when --once ends it."""
    seq = notes.last_seq() if after is None else after
    printed = 0
    while True:
        for event in notes.events(seq):
            seq = event["seq"]
            if event["author"] != READER:
                continue
            print(json.dumps(watch_line(notes, event), ensure_ascii=False), flush=True)
            printed += 1
        if once:
            return {"after": seq, "printed": printed}
        time.sleep(1.0)


def export_markdown(notes: Notes, conn, paper: str) -> str:
    summary = routes.paper_rows(conn, "id = ?", (paper,))[0]
    lines = [f"# {summary['title']}", "", f"{summary['label']}, {summary['container'] or ''}".rstrip(", "), ""]
    for note in notes.search(paper=paper, limit=10000):
        lines.append(f"## p. {note['page']}")
        lines.append("")
        if note["quote"]:
            lines.append("> " + note["quote"].replace("\n", "\n> "))
            lines.append(f"> ({summary['label']}, p. {note['page']})")
            lines.append("")
        if note["body"]:
            lines.append(note["body"])
            lines.append("")
        for message in notes.get(note["id"])["messages"]:
            lines.append(f"**{message['author']}:** {message['body']}")
            lines.append("")
        if note["tags"]:
            lines.append(" ".join("#" + t for t in note["tags"]))
            lines.append("")
    return "\n".join(lines)


def cmd_notes(args) -> dict:
    cfg, store = open_store()
    notes = routes.notes_for(store)
    conn = index_mod.connect(store.index_path, readonly=True)
    try:
        ids = [r[0] for r in conn.execute("SELECT id FROM papers")]
        paper = resolve_prefix(args.paper, ids) if getattr(args, "paper", None) else None
        if args.action == "search":
            if args.kind and args.kind not in KINDS:
                raise Refusal("bad_kind", f"--kind, one of {', '.join(KINDS)}", "paperbank notes search --kind highlight")
            found = notes.search(" ".join(args.terms), paper=paper, color=args.color, kind=args.kind, tag=args.tag,
                                 deleted=args.deleted, commented=args.commented, limit=args.limit)
            found = routes.with_papers(conn, found)
            for note in found:
                note["read"] = f"paperbank notes show {note['id']}"
            return {"count": len(found), "notes": found}
        if args.action == "watch":
            return watch(notes, args.after, args.once)
        if not args.terms:
            raise Refusal("missing_args", f"the id for notes {args.action}", f"paperbank notes {args.action} <id>")
        if args.action == "show":
            return routes.with_papers(conn, [notes.get(args.terms[0])])[0]
        if args.action == "reply":
            text = " ".join(args.terms[1:]) if len(args.terms) > 1 else sys.stdin.read()
            author = args.as_ or "agent"
            if author == READER:
                raise Refusal("reader_name", "an agent name other than 'user' (that name is the reader's)",
                              f"paperbank notes reply {args.terms[0]} 'text' --as agent")
            return routes.with_papers(conn, [notes.reply(args.terms[0], text, author)])[0]
        paper = resolve_prefix(args.terms[0], ids)
        return {"paper": paper, "markdown": export_markdown(notes, conn, paper)}
    finally:
        conn.close()
        notes.close()


def add_parser(sub) -> None:
    s = sub.add_parser("notes", help="search | show | reply | watch | export: the reader's notes and threads")
    s.add_argument("action", choices=ACTIONS)
    s.add_argument("terms", nargs="*", help="search words; a note id (show, reply) and the reply text; a paper id (export)")
    s.add_argument("--paper", help="search: only this paper's notes")
    s.add_argument("--tag")
    s.add_argument("--color", help="#rrggbb")
    s.add_argument("--kind", help=", ".join(KINDS))
    s.add_argument("--commented", action="store_true", help="search: only notes with a comment or a reply")
    s.add_argument("--deleted", action="store_true", help="search: deleted notes instead")
    s.add_argument("--limit", type=int, default=50)
    s.add_argument("--as", dest="as_", help="reply: the agent's name (default agent)")
    s.add_argument("--after", type=int, help="watch: start after this event seq (default: now)")
    s.add_argument("--once", action="store_true", help="watch: print what is pending and stop")
    s.set_defaults(run=cmd_notes)
