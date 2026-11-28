"""The reader's HTTP side, mounted in `paperbank serve`: the web app, the library listing and the notes.

  GET    /api/library?q=<words>          papers (all, last read first; or matching title, authors, abstract) and
                                         page hits from the full text
  GET    /api/paper/<id>                 one paper's summary, CSL record and reading position
  GET    /api/notes?q=&paper=&color=&kind=&tag=&deleted=1&commented=1&limit=&offset=
  POST   /api/notes                      {paper, page, kind, anchor, color?, quote?, body?, tags?, shot?: base64 PNG}
  GET    /api/notes/<id>                 the note with its thread
  PATCH  /api/notes/<id>                 {body?, color?, tags?, anchor?, quote?}
  DELETE /api/notes/<id>                 mark deleted; POST /api/notes/<id>/restore brings it back
  POST   /api/notes/<id>/messages        {body}: a reply from the reader
  DELETE /api/notes/<id>/messages/<mid>  take back one of the reader's own replies
  GET    /api/notes-meta                 tags and colours in use
  POST   /api/reading                    {paper, page}
  GET    /api/export/<paper id>.md       the paper's notes as Markdown
  GET    /api/events?after=<seq>         server-sent events, one per write, from any writer (an agent's CLI too)
  GET    /shot/<note id>.png             the picture of a region note
  GET    /assets/..., any other page     the built web app (src/paperbank/web)
"""

from __future__ import annotations

import base64
import json
import mimetypes
import time
from pathlib import Path

from .. import search as search_mod
from ..identity import resolve_prefix
from ..refusal import Refusal
from . import shape
from .db import READER, Notes

WEB = Path(__file__).resolve().parent.parent / "web"
APP_PAGES = ("/", "/read/", "/notes")
PAPER_FIELDS = "id, title, authors, year, container, container_short, doi, kind, total_pages, parent"


def notes_for(store) -> Notes:
    return Notes(store.root / "notes")


def paper_rows(conn, where: str = "1", params: tuple = ()) -> list[dict]:
    rows = conn.execute(f"SELECT {PAPER_FIELDS} FROM papers WHERE {where}", params).fetchall()
    papers = []
    for row in rows:
        paper = dict(row)
        paper["label"] = shape.cite_label(row["authors"], row["year"])
        papers.append(paper)
    return papers


def reference_text(conn, paper: str) -> str:
    rows = paper_rows(conn, "id = ?", (paper,))
    if not rows:
        return ""
    p = rows[0]
    return " ".join(str(v) for v in (p["label"], p["title"], p["authors"], p["container"], p["year"]) if v)


def library(conn, notes: Notes, q: str) -> dict:
    reading = notes.reading()
    noted = notes.papers_with_notes()
    if q.strip():
        papers = []
        for hit in search_mod.search_meta(conn, q, {}, 60):
            papers.extend(paper_rows(conn, "id = ?", (hit["id"],)))
        try:
            pages = search_mod.search_pages(conn, q, {}, 60, False)
        except Refusal:
            pages = []
    else:
        papers = paper_rows(conn, "kind != 'supporting-information' OR kind IS NULL")
        papers.sort(key=lambda p: (max((reading.get(p["id"]) or {}).get("at") or "", noted.get(p["id"]) or ""),
                                   p["year"] or 0), reverse=True)
        pages = []
    for paper in papers:
        paper["read"] = reading.get(paper["id"])
        paper["noted"] = noted.get(paper["id"])
    return {"papers": papers, "pages": pages}


def static(handler, path: str) -> bool:
    if not WEB.is_dir():
        handler.send(503, b"paperbank web app is not built: cd web && pnpm install && pnpm build", "text/plain")
        return True
    target = (WEB / path.lstrip("/")).resolve()
    if path.startswith("/assets/") and target.is_file() and WEB in target.parents:
        kind = mimetypes.guess_type(target.name)[0] or "application/octet-stream"
        if target.suffix == ".mjs":
            kind = "text/javascript"
        handler.send(200, target.read_bytes(), kind, cache="public, max-age=31536000, immutable")
        return True
    if path == "/" or path.startswith("/read/") or path == "/notes":
        handler.send(200, (WEB / "index.html").read_bytes(), "text/html; charset=utf-8", cache="no-cache")
        return True
    return False


def events(handler, store, after: int | None) -> None:
    handler.send_response(200)
    handler.send_header("Content-Type", "text/event-stream")
    handler.send_header("Cache-Control", "no-cache")
    handler.end_headers()
    notes = notes_for(store)
    after = notes.last_seq() if after is None else after
    quiet = 0.0
    try:
        while True:
            found = notes.events(after)
            for event in found:
                after = event["seq"]
                handler.wfile.write(f"id: {after}\ndata: {json.dumps(event)}\n\n".encode())
            if found:
                handler.wfile.flush()
                quiet = 0.0
            elif quiet >= 15:
                handler.wfile.write(b": still here\n\n")
                handler.wfile.flush()
                quiet = 0.0
            time.sleep(0.5)
            quiet += 0.5
    except (BrokenPipeError, ConnectionResetError):
        return
    finally:
        notes.close()


def handle(handler, method: str, path: str, args: dict, body: dict, store, conn) -> bool:
    """Answer one request if it belongs to the reader; False leaves it to serve's own routes."""
    if method == "GET" and (path.startswith("/assets/") or path in ("/", "/notes") or path.startswith("/read/")):
        return static(handler, path)
    if not (path.startswith("/api/") or path.startswith("/shot/")):
        return False
    notes = notes_for(store)
    try:
        return route(handler, method, path, args, body, conn, notes)
    finally:
        notes.close()


def route(handler, method: str, path: str, args: dict, body: dict, conn, notes: Notes) -> bool:
    ids = [r[0] for r in conn.execute("SELECT id FROM papers")]
    if method == "GET" and path == "/api/library":
        handler.json(library(conn, notes, args.get("q", "")))
        return True
    if method == "GET" and path.startswith("/api/paper/"):
        paper = resolve_prefix(path.rsplit("/", 1)[1], ids)
        summary = paper_rows(conn, "id = ?", (paper,))[0]
        summary["read"] = notes.reading().get(paper)
        summary["record"] = search_mod.record(conn, paper)
        handler.json(summary)
        return True
    if method == "POST" and path == "/api/reading":
        notes.mark_read(resolve_prefix(str(body.get("paper", "")), ids), int(body.get("page") or 1))
        handler.json({"ok": True})
        return True
    if method == "GET" and path == "/api/notes-meta":
        handler.json({"tags": notes.tags(), "colors": notes.colors()})
        return True
    if method == "GET" and path.startswith("/shot/"):
        target = notes.shot_path(Path(path).stem)
        if not target.is_file():
            raise Refusal("no_shot", f"a picture for note {Path(path).stem}", "GET /api/notes/<id>")
        handler.send(200, target.read_bytes(), "image/png", cache="public, max-age=31536000, immutable")
        return True
    if method == "GET" and path.startswith("/api/export/") and path.endswith(".md"):
        from .export import export_markdown
        paper = resolve_prefix(Path(path).stem, ids)
        handler.send(200, export_markdown(notes, conn, paper).encode(), "text/markdown; charset=utf-8")
        return True
    if path == "/api/notes" and method == "GET":
        found = notes.search(args.get("q", ""), paper=args.get("paper"), color=args.get("color"),
                             kind=args.get("kind"), tag=args.get("tag"), deleted=bool(args.get("deleted")),
                             commented=bool(args.get("commented")), limit=min(int(args.get("limit") or 200), 1000),
                             offset=int(args.get("offset") or 0))
        handler.json({"notes": with_papers(conn, found)})
        return True
    if path == "/api/notes" and method == "POST":
        paper = resolve_prefix(str(body.get("paper", "")), ids)
        shot = base64.b64decode(body["shot"].split(",")[-1]) if body.get("shot") else None
        note = notes.create({**body, "paper": paper}, READER, reference_text(conn, paper), shot)
        handler.json(with_papers(conn, [note])[0])
        return True
    parts = path.split("/")
    if len(parts) >= 4 and parts[2] == "notes":
        note_id = parts[3]
        if method == "GET" and len(parts) == 4:
            note = notes.get(note_id)
        elif method == "PATCH" and len(parts) == 4:
            note = notes.update(note_id, body, READER)
        elif method == "DELETE" and len(parts) == 4:
            note = notes.delete(note_id, READER)
        elif method == "POST" and parts[4:] == ["restore"]:
            note = notes.delete(note_id, READER, restore=True)
        elif method == "POST" and parts[4:] == ["messages"]:
            note = notes.reply(note_id, str(body.get("body") or ""), READER)
        elif method == "DELETE" and len(parts) == 6 and parts[4] == "messages":
            note = notes.unreply(note_id, parts[5], READER)
        else:
            return False
        handler.json(with_papers(conn, [note])[0])
        return True
    return False


def with_papers(conn, found: list[dict]) -> list[dict]:
    cache: dict[str, dict | None] = {}
    for note in found:
        if note["paper"] not in cache:
            rows = paper_rows(conn, "id = ?", (note["paper"],))
            cache[note["paper"]] = rows[0] if rows else None
        note["source"] = cache[note["paper"]]
    return found
