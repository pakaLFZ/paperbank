"""The reader's HTTP side, mounted in `paperbank serve`: the web app, the library listing and the notes.

  GET    /api/library?q=<words>          papers (all, last read first; or matching title, authors, abstract), each with
                                         `added` (when it was filed here) and `read`, and page hits from the full text
  GET    /api/paper/<id>                 one paper's summary, CSL record and reading position
  PATCH  /api/paper/<id>                 {title?, pinned?}: show the paper under this title (notes.db; "" brings back
                                         the registry's; record.json is never touched); pin it or take the pin off
  *      /api/folders                    the hand-made topic folders: list, file, rename, remove (filing.py)
  *      /api/links                      the Links map: links found and made by hand, clusters, places (links.py)
  GET    /api/topics                     {folders, papers}: hand-made folders, then the rest grouped by topic (folders.py),
                                         and every paper's summary as in /api/library
  DELETE /api/paper/<id>?notes=1         take the paper out of the library: its folder moves to <root>/trash/<id>/
                                         (nothing is erased), its by-name link and index rows go; notes=1 also marks
                                         its notes deleted
  GET    /api/cite/<id>?style=           {bibtex, ris, text, style}: the citation from the stored CSL record, text in
                                         the chosen style (Settings) unless ?style= names another; null without [cite]
  GET    /api/zotero, POST /api/zotero/import, POST /api/zotero/export, GET /api/zotero/export.zip: zotero/routes.py
  POST   /api/format                     {item, style?}: {text, style}: a registry CSL-JSON item (a cited paper the reader
                                         fetched from doi.org) in the chosen style, as /api/cite formats; null without [cite]
  GET    /api/settings                   {cite_style, cite_styles: [{key, label, example}], ingest_jobs}: each example is one built-in
                                         paper (Vaswani et al. 2017) in that style
  PATCH  /api/settings                   {cite_style?, ingest_jobs?}: ingest_jobs (1-16) is how many dropped papers are read and
                                         looked up at once while filing (dropin.py)
  POST   /api/inbox                      raw bytes of a dropped PDF (header X-Filename): into inbox/, then ingest
  GET    /api/inbox                      {running, files}: each dropped PDF's progress (dropin.py)
  GET    /api/notes?q=&paper=&color=&kind=&tag=&deleted=1&commented=1&limit=&offset=
  POST   /api/notes                      {paper, page, kind, anchor, color?, quote?, body?, tags?, shot?: base64 PNG,
                                          id?: 12 hex digits made by the reader; a repeat with the same id answers
                                          with the note already stored and changes nothing}
  GET    /api/notes/<id>                 the note with its thread
  PATCH  /api/notes/<id>                 {body?, color?, tags?, anchor?, quote?, shot?: base64 PNG}
  DELETE /api/notes/<id>                 mark deleted; POST /api/notes/<id>/restore brings it back
  POST   /api/notes/<id>/messages        {body}: a reply from the reader
  DELETE /api/notes/<id>/messages/<mid>  take back one of the reader's own replies
  GET    /api/notes-meta                 tags and colours in use
  POST   /api/reading                    {paper, page}
  GET    /api/export/<paper id>.md       the paper's notes as Markdown
  GET    /api/events?after=<seq>&client=desktop   server-sent events, one per write, from any writer (an agent's CLI too);
                                         client=desktop counts the stream as a desktop app (`apps` in /api/ping)
  GET    /api/bundle?ids=<id>,<id>       the papers whole, with their notes, as a tar (transfer.py)
  POST   /api/bundle                     a tar from GET /api/bundle: papers this library lacks are filed, notes merged
  POST   /api/navigate                   {paper?, page?, note?, author?}: every desktop app goes there (a "navigate"
                                         event whose message is the address); {path, seq, apps}
  GET    /api/viewing                    the paper and page open in the reader and the words selected there
  POST   /api/viewing                    {paper, page, selection: null | {page, quote, rects}}: the reader's own report
  GET    /api/invitations?pending=1      agents' invitations to look at a page or sentence (attention.py)
  POST   /api/invitations/<id>           {answer: followed | declined}
  GET    /shot/<note id>.png             the picture of a region note
  POST   /api/files                      raw bytes of a file attached to a comment (header X-Filename, URL-encoded);
                                         answers {url, name, size, type}; the file is kept under its sha256
  GET    /files/<sha256>/<name>          an attached file
  GET    /assets/..., any other page     the built web app (src/paperbank/web)
"""

from __future__ import annotations

import base64
import functools
import hashlib
import json
import mimetypes
import re
import threading
import time
from pathlib import Path
from urllib.parse import quote, unquote

from .. import citeformat, citestyles, transfer
from ..added import added_at
from .. import index as index_mod
from .. import search as search_mod
from ..identity import resolve_prefix
from ..refusal import Refusal
from . import attention, filing, links, shape
from .db import READER, Notes
from ..zotero import routes as zotero_routes
from .dropin import dropin_for, filing_jobs_shown, set_filing_jobs
from .folders import folders

WEB = Path(__file__).resolve().parent.parent / "web"
APP_PAGES = ("/", "/notes", "/topics", "/settings")
PAPER_FIELDS = "id, title, authors, year, container, container_short, doi, kind, total_pages, parent"
MAX_FILE_BYTES = 64 * 1024 * 1024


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


def retitle(papers: list[dict], titles: dict[str, str]) -> list[dict]:
    for paper in papers:
        if paper and paper["id"] in titles:
            paper["title"] = titles[paper["id"]]
    return papers


def library(conn, notes: Notes, q: str, store) -> dict:
    reading = notes.reading()
    noted = notes.papers_with_notes()
    titles = notes.titles()
    if q.strip():
        papers = []
        for paper, title in titles.items():
            if q.strip().casefold() in title.casefold():
                papers.extend(paper_rows(conn, "id = ?", (paper,)))
        found = set()
        for paper in papers:
            found.add(paper["id"])
        for hit in search_mod.search_meta(conn, q, {}, 60, typing=True):
            if hit["id"] not in found:
                papers.extend(paper_rows(conn, "id = ?", (hit["id"],)))
        try:
            pages = search_mod.search_pages(conn, q, {}, 60, False, typing=True)
        except Refusal:
            pages = []
    else:
        papers = paper_rows(conn, "kind != 'supporting-information' OR kind IS NULL")
        listed = {paper["id"] for paper in papers}
        for paper in notes.pins():
            if paper not in listed:
                papers.extend(paper_rows(conn, "id = ?", (paper,)))
        papers.sort(key=lambda p: (max((reading.get(p["id"]) or {}).get("at") or "", noted.get(p["id"]) or ""),
                                   p["year"] or 0), reverse=True)
        pages = []
    retitle(papers, titles)
    pins = notes.pins()
    for paper in papers:
        paper["read"] = reading.get(paper["id"])
        paper["noted"] = noted.get(paper["id"])
        paper["pinned"] = pins.get(paper["id"])
        paper["added"] = added_at(store.locate(paper["id"]))
    if not q.strip():
        papers.sort(key=lambda p: p["pinned"] or "", reverse=True)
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
    if path in APP_PAGES or path.startswith("/read/"):
        handler.send(200, (WEB / "index.html").read_bytes(), "text/html; charset=utf-8", cache="no-cache")
        return True
    return False


def files_root(store) -> Path:
    return store.root / "notes" / "files"


def file_name(raw: str) -> str:
    name = re.sub(r"[\x00-\x1f/\\]+", "", Path(unquote(raw or "")).name).strip(" .")
    return name[:180] or "file"


def upload(handler, store) -> None:
    """Keep the request body as an attached file under its sha256 (an identical file is stored once)."""
    size = int(handler.headers.get("Content-Length") or 0)
    if size <= 0 or size > MAX_FILE_BYTES:
        raise Refusal("bad_file", f"a file of 1 byte to {MAX_FILE_BYTES // 2**20} MB in the request body",
                      "POST /api/files with the file's bytes and an X-Filename header")
    data = handler.rfile.read(size)
    digest = hashlib.sha256(data).hexdigest()
    name = file_name(handler.headers.get("X-Filename", ""))
    folder = files_root(store) / digest
    target = folder / name
    if not target.is_file():
        folder.mkdir(parents=True, exist_ok=True)
        partial = folder / f".{name}.partial"
        partial.write_bytes(data)
        partial.replace(target)
    kind = mimetypes.guess_type(name)[0] or "application/octet-stream"
    handler.json({"url": f"/files/{digest}/{quote(name)}", "name": name, "size": size, "type": kind})


def attached(handler, store, path: str) -> bool:
    parts = path.split("/")
    if len(parts) != 4 or not re.fullmatch(r"[0-9a-f]{64}", parts[2]):
        return False
    folder = files_root(store) / parts[2]
    target = (folder / file_name(parts[3])).resolve()
    if not target.is_file() or folder.resolve() not in target.parents:
        raise Refusal("no_file", f"an attached file {parts[2][:12]}/{parts[3]}", "POST /api/files to attach it")
    kind = mimetypes.guess_type(target.name)[0] or "application/octet-stream"
    handler.send(200, target.read_bytes(), kind, cache="private, max-age=31536000, immutable")
    return True


APPS: dict[int, int] = {}
APPS_LOCK = threading.Lock()


def apps(port: int) -> int:
    """Desktop apps following the event stream on this port now."""
    with APPS_LOCK:
        return APPS.get(port, 0)


def count_app(port: int, step: int) -> None:
    with APPS_LOCK:
        APPS[port] = APPS.get(port, 0) + step


def events(handler, store, after: int | None, client: str | None = None) -> None:
    port = handler.server.server_address[1]
    if client == "desktop":
        count_app(port, 1)
    try:
        stream(handler, store, after)
    finally:
        if client == "desktop":
            count_app(port, -1)


def stream(handler, store, after: int | None) -> None:
    handler.send_response(200)
    handler.cors()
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
    if method == "GET" and (path.startswith("/assets/") or path in APP_PAGES or path.startswith("/read/")):
        return static(handler, path)
    if method == "GET" and path.startswith("/files/"):
        return attached(handler, store, path)
    if not (path.startswith("/api/") or path.startswith("/shot/")):
        return False
    if path.startswith("/api/zotero"):
        return zotero_routes.route(handler, method, path, body, store, notes_for, reference_text)
    notes = notes_for(store)
    try:
        return route(handler, method, path, args, body, conn, notes, store)
    finally:
        notes.close()


def csl_item(conn, paper: str) -> dict:
    item = (search_mod.record(conn, paper) or {}).get("csl")
    if not item:
        raise Refusal("no_record", f"a citation record for paper {paper[:12]}",
                      f"paperbank review resolve {paper[:12]} --doi 10.xxxx/...")
    return item


def formatted(item: dict, style: str) -> str | None:
    try:
        return citeformat.to_text([item], citestyles.path(style))[0]
    except Refusal:
        return None


def cite(conn, paper: str, style: str) -> dict:
    item = csl_item(conn, paper)
    return {"bibtex": citeformat.to_bibtex(item), "ris": citeformat.to_ris(item), "text": formatted(item, style),
            "style": style}


@functools.cache
def style_examples() -> tuple:
    styles = []
    for key, label in citestyles.STYLES.items():
        example = {
            "key": key,
            "label": label,
            "example": formatted(citestyles.EXAMPLE, key),
        }
        styles.append(example)
    return tuple(styles)


def settings(notes: Notes) -> dict:
    """The chosen citation style and every style the reader can choose, each shown on one built-in paper (citestyles.EXAMPLE), formatted once per server."""
    return {"cite_style": notes.setting("cite_style", citestyles.DEFAULT), "cite_styles": list(style_examples())}


def remove_paper(store, notes: Notes, paper: str, with_notes: bool) -> dict:
    """Take a paper out of the library without erasing anything: its folder moves to <root>/trash/<id>/, where moving it back and running `paperbank reindex` restores it."""
    folder = store.paper_dir(paper)
    trash = store.root / "trash" / paper
    with store.lock(wait_s=20):
        if trash.exists():
            raise Refusal("exists", f"no folder at {trash} already", f"move {trash} aside, then delete again")
        trash.parent.mkdir(exist_ok=True)
        store.unlink_by_name(paper)
        folder.replace(trash)
        store.event(trash, "removed")
        store.log("ingest", {"action": "removed", "id": paper, "trash": str(trash)})
        conn = index_mod.connect(store.index_path)
        with index_mod.filing(store, conn):
            index_mod.delete(conn, paper)
        conn.close()
    deleted = notes.delete_paper_notes(paper, READER) if with_notes else 0
    return {"id": paper, "removed": True, "trash": str(trash), "notes_deleted": deleted}


def route(handler, method: str, path: str, args: dict, body: dict, conn, notes: Notes, store) -> bool:
    ids = [r[0] for r in conn.execute("SELECT id FROM papers")]
    if method == "GET" and path == "/api/bundle":
        papers = [resolve_prefix(each, ids) for each in args.get("ids", "").split(",") if each]
        data = transfer.export_bundle(store, notes, papers, files_root(store))
        handler.send(200, data, "application/x-tar")
        return True
    if method == "POST" and path == "/api/navigate":
        paper = resolve_prefix(str(body["paper"]), ids) if body.get("paper") else None
        moved = attention.navigate(notes, attention.app_path(paper, body.get("page"), body.get("note")), str(body.get("author") or "agent"))
        handler.json({**moved, "apps": apps(handler.server.server_address[1])})
        return True
    if method == "GET" and path == "/api/library":
        handler.json(library(conn, notes, args.get("q", ""), store))
        return True
    if path.startswith("/api/paper/"):
        paper = resolve_prefix(path.rsplit("/", 1)[1], ids)
        if method == "DELETE":
            handler.json(remove_paper(store, notes, paper, bool(args.get("notes"))))
            return True
        if method == "PATCH" and "title" in body:
            notes.rename(paper, str(body.get("title") or ""))
        if method == "PATCH" and "pinned" in body:
            notes.pin(paper, bool(body["pinned"]))
        summary = retitle(paper_rows(conn, "id = ?", (paper,)), notes.titles())[0]
        summary["read"] = notes.reading().get(paper)
        summary["pinned"] = notes.pins().get(paper)
        summary["record"] = search_mod.record(conn, paper)
        handler.json(summary)
        return True
    if path == "/api/folders":
        return filing.route(handler, method, args, body, conn, notes)
    if path.startswith("/api/links"):
        return links.route(handler, method, path, args, body, conn, notes)
    if method == "GET" and path == "/api/topics":
        handler.json({"folders": folders(conn, notes), "papers": library(conn, notes, "", store)["papers"]})
        return True
    if method == "GET" and path.startswith("/api/cite/"):
        style = args.get("style") or notes.setting("cite_style", citestyles.DEFAULT)
        handler.json(cite(conn, resolve_prefix(path.rsplit("/", 1)[1], ids), style))
        return True
    if method == "POST" and path == "/api/format":
        if not isinstance(body.get("item"), dict):
            raise Refusal("no_item", "a CSL-JSON item as {\"item\": {...}}", "POST /api/format {\"item\": <CSL-JSON>}")
        style = body.get("style") or notes.setting("cite_style", citestyles.DEFAULT)
        handler.json({"text": formatted({**body["item"], "id": "cited"}, style), "style": style})
        return True
    if path == "/api/settings" and method in ("GET", "PATCH"):
        if method == "PATCH" and "cite_style" in body:
            citestyles.path(str(body["cite_style"]))
            notes.set_setting("cite_style", str(body["cite_style"]))
        if method == "PATCH" and "ingest_jobs" in body:
            set_filing_jobs(notes, body["ingest_jobs"])
        handler.json({**settings(notes), "ingest_jobs": filing_jobs_shown(store, notes)})
        return True
    if method == "GET" and path == "/api/inbox":
        handler.json(dropin_for(store).state())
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
        handler.json({"notes": with_papers(conn, found, notes.titles())})
        return True
    if path == "/api/notes" and method == "POST":
        paper = resolve_prefix(str(body.get("paper", "")), ids)
        shot = base64.b64decode(body["shot"].split(",")[-1]) if body.get("shot") else None
        note = notes.create({**body, "paper": paper}, READER, reference_text(conn, paper), shot)
        handler.json(with_papers(conn, [note], notes.titles())[0])
        return True
    if path == "/api/viewing" and method in ("GET", "POST"):
        handler.json((attention.set_viewing(notes, body) if method == "POST" else attention.viewing(notes)) or {})
        return True
    if method == "GET" and path == "/api/invitations":
        found = attention.invitations(notes, pending=bool(args.get("pending")))
        handler.json({"invitations": with_papers(conn, found, notes.titles())})
        return True
    if method == "POST" and path.startswith("/api/invitations/"):
        handler.json(attention.answer(notes, path.rsplit("/", 1)[1], str(body.get("answer") or ""), READER))
        return True
    parts = path.split("/")
    if len(parts) >= 4 and parts[2] == "notes":
        note_id = parts[3]
        if method == "GET" and len(parts) == 4:
            note = notes.get(note_id)
        elif method == "PATCH" and len(parts) == 4:
            if body.get("shot"):
                notes.set_shot(note_id, base64.b64decode(body["shot"].split(",")[-1]))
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
        handler.json(with_papers(conn, [note], notes.titles())[0])
        return True
    return False


def with_papers(conn, found: list[dict], titles: dict[str, str] | None = None) -> list[dict]:
    cache: dict[str, dict | None] = {}
    for note in found:
        if note["paper"] not in cache:
            rows = retitle(paper_rows(conn, "id = ?", (note["paper"],)), titles or {})
            cache[note["paper"]] = rows[0] if rows else None
        note["source"] = cache[note["paper"]]
    return found


MAX_BUNDLE_BYTES = 4 * 2**30


def receive_bundle(handler, store) -> None:
    """POST /api/bundle: the request body is a bundle; its papers and notes join this library."""
    size = int(handler.headers.get("Content-Length") or 0)
    if size <= 0 or size > MAX_BUNDLE_BYTES:
        raise Refusal("bad_bundle", f"a bundle of 1 byte to {MAX_BUNDLE_BYTES // 2**30} GB in the request body", "GET /api/bundle?ids=<id> from the other library")
    data = handler.rfile.read(size)
    notes = notes_for(store)
    try:
        handler.json(transfer.import_bundle(store, notes, files_root(store), data, READER))
    finally:
        notes.close()
