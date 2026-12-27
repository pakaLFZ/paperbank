"""paperbank notes: what the reader marked and wrote in the reader, for agents.

  notes search ['words'] [--paper ID] [--tag T] [--color #rrggbb] [--kind K] [--commented] [--deleted] [--limit N]
  notes show <note id>                    the note, its reference and its whole thread
  notes reply <note id> 'text' [--as A]   a reply in the note's thread; the reader sees it at once
  notes watch [--once] [--after SEQ]      one JSON line per thing the reader did: note, edit, message, delete
  notes export <paper id>                 the paper's notes as Markdown, in page order, each with its reference
  notes highlight <paper id> 'sentence' ['sentence'...] [--page N] [--color #rrggbb] [--comment 'why'] [--tag T] [--as A]
                                          each sentence, copied from `paperbank read`, highlighted where it stands in the PDF
"""

from __future__ import annotations

import json
import sys
import time

from .. import index as index_mod
from ..identity import resolve_prefix
from .. import pdftext
from ..notes import routes, sentence
from ..notes.export import export_markdown
from ..notes.db import READER, Notes
from ..notes.shape import KINDS
from ..refusal import Refusal
from .library import open_store

ACTIONS = ("search", "show", "reply", "watch", "export", "highlight")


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
            if event["author"] != READER or not event["note"] or event["kind"] in ("invite", "answer"):
                continue
            print(json.dumps(watch_line(notes, event), ensure_ascii=False), flush=True)
            printed += 1
        if once:
            return {"after": seq, "printed": printed}
        time.sleep(1.0)


def agent_name(args, fix: str) -> str:
    author = args.as_ or "agent"
    if author == READER:
        raise Refusal("reader_name", "an agent name other than 'user' (that name is the reader's)", fix)
    return author


def locate(store, paper: str, quotes: list[str], page: int | None, command: str) -> list[dict]:
    """Where each sentence stands: exactly one place each (on `page` when given), or a refusal naming the fix. `command` is the verb the fixes repeat, e.g. "paperbank notes highlight"."""
    import pymupdf

    read_fix = f"paperbank read {paper[:8]} --pages {page or 1}  (copy the sentence's words exactly)"
    found = []
    with pymupdf.open(store.locate(paper) / "paper.pdf") as doc:
        if page is not None and not 1 <= page <= doc.page_count:
            raise Refusal("bad_page", f"--page from 1 to {doc.page_count}", f"{command} {paper[:8]} 'sentence' --page 1")
        numbers = [page] if page else range(1, doc.page_count + 1)
        for quote in quotes:
            hits = []
            for number in numbers:
                sheet = doc[number - 1]
                words = sheet.get_text("words")
                for covered in sentence.occurrences(quote, words):
                    hits.append({
                        "page": number,
                        "rects": sentence.line_rects(words, covered, sheet.rect.width, sheet.rect.height),
                        "quote": sentence.matched_text(words, covered),
                    })
            if not hits:
                where = f"page {page}" if page else "any page"
                raise Refusal("sentence_not_found", f"the words of '{quote[:80]}' as they stand on {where}", read_fix)
            if len(hits) > 1:
                pages = []
                for hit in hits:
                    pages.append(hit["page"])
                raise Refusal("sentence_ambiguous", f"one place for '{quote[:80]}'; it stands on pages {pages}",
                              f"{command} {paper[:8]} '<a longer sentence>' --page {pages[0]}", pages=pages)
            found.append(hits[0])
    return found


def highlight(store, notes: Notes, conn, paper: str, quotes: list[str], args) -> dict:
    """Every sentence is found exactly once before any is written, so a refused call leaves no highlight behind."""
    author = agent_name(args, f"paperbank notes highlight {paper[:8]} 'sentence' --as agent")
    found = locate(store, paper, quotes, args.page, "paperbank notes highlight")
    reference = routes.reference_text(conn, paper)
    made = []
    for hit in found:
        data = {
            "paper": paper,
            "page": hit["page"],
            "kind": "highlight",
            "anchor": {"rects": hit["rects"]},
            "quote": hit["quote"],
            "body": args.comment or "",
            "tags": [args.tag] if args.tag else [],
        }
        if args.color:
            data["color"] = args.color
        note = notes.create(data, author, reference)
        made.append({
            "id": note["id"],
            "page": note["page"],
            "quote": note["quote"],
            "read": f"paperbank notes show {note['id']}",
        })
    return {"paper": paper, "count": len(made), "highlights": made}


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
            author = agent_name(args, f"paperbank notes reply {args.terms[0]} 'text' --as agent")
            return routes.with_papers(conn, [notes.reply(args.terms[0], text, author)])[0]
        paper = resolve_prefix(args.terms[0], ids)
        if args.action == "highlight":
            if len(args.terms) < 2:
                raise Refusal("missing_args", "a sentence to highlight after the paper id",
                              f"paperbank notes highlight {paper[:8]} 'the sentence as paperbank read prints it'")
            pdftext.require("pymupdf")
            return highlight(store, notes, conn, paper, args.terms[1:], args)
        return {"paper": paper, "markdown": export_markdown(notes, conn, paper)}
    finally:
        conn.close()
        notes.close()


def add_parser(sub) -> None:
    s = sub.add_parser("notes", help="search | show | reply | watch | export | highlight: the reader's notes and threads")
    s.add_argument("action", choices=ACTIONS)
    s.add_argument("terms", nargs="*", help="search words; a note id (show, reply) and the reply text; a paper id (export); a paper id and sentences (highlight)")
    s.add_argument("--paper", help="search: only this paper's notes")
    s.add_argument("--tag")
    s.add_argument("--color", help="#rrggbb")
    s.add_argument("--page", type=int, help="highlight: look for the sentences on this page only")
    s.add_argument("--comment", help="highlight: why the sentence matters; a commented highlight is listed as a note")
    s.add_argument("--kind", help=", ".join(KINDS))
    s.add_argument("--commented", action="store_true", help="search: only notes with a comment or a reply")
    s.add_argument("--deleted", action="store_true", help="search: deleted notes instead")
    s.add_argument("--limit", type=int, default=50)
    s.add_argument("--as", dest="as_", help="reply, highlight: the agent's name (default agent)")
    s.add_argument("--after", type=int, help="watch: start after this event seq (default: now)")
    s.add_argument("--once", action="store_true", help="watch: print what is pending and stop")
    s.set_defaults(run=cmd_notes)
