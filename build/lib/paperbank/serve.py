"""HTTP on 127.0.0.1: the reader (a web app to search, read and annote papers; notes/routes.py), JSON endpoints and
the PDFs. The library folders are only read; the reader writes nothing but <root>/notes/ and the page pictures in
<root>/cache/pages/ (pagepics.py).

  GET /api/ping                       {"service": "paperbank", "version", "reader", "loads", "apps"}: loads = browser page loads on this port
                                      so far; apps = desktop apps following its event stream now
  GET /api/filter?q=<filter json>     papers
  GET /api/search?q=<words>&exact=1   page hits
  GET /api/show/<id>                  record + analysis
  GET /pdf/<id>                       the PDF
  GET /pages/<id>/<n>.jpg             a picture of page n, drawn once and kept (pagepics.py)
  GET /, /read/<id>, /notes, /topics the reader (notes/routes.py lists its endpoints)
  POST /api/open-port                 {"port", "loads"}: a new loopback port no VS Code forward has seen, same app
  POST /api/open-port/wait            {"port", "after", "ms"} -> {"loaded"}: a browser page load beyond `after`
  GET /go?to=<https page>             sends the browser on to the page (a publisher's, for `request open` through an ssh session)

Page loads are counted per port (a GET with Sec-Fetch-Dest document or iframe, or without that header one that
accepts text/html), so `paperbank open` can tell a page that loaded from a forward that relays nothing (folio
spec/live/vscode-open.md).
"""

from __future__ import annotations

import json
import re
import socket
import subprocess
import sys
import threading
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

from . import __version__
from . import csl as csl_mod
from . import index as index_mod
from . import search as search_mod
from .identity import resolve_prefix
from .notes import dropin
from .notes import routes as reader
from .pagepics import PagePictures
from .portable import detached
from .refusal import Refusal
from .store import Store, read_json

# Raised with every request the web app gains (tests/test_desktop.py keeps the list), and READER_NEEDED in src-tauri/src/tunnel.rs
# with it: the desktop app updates a host whose reader is older than its pages need.
READER_VERSION = 6
# A desktop shell (Tauri v2) serves the web app from its own origin and talks to this server: those origins, and
# only those, may read its answers. A browser on the server's own address needs no header.
APP_ORIGINS = ("tauri://localhost", "http://tauri.localhost", "https://tauri.localhost")


def port_answers(port: int, root: str | None = None) -> str | None:
    """None if nothing listens; 'paperbank' if our server does; 'other' if something else holds the port, or, with `root`, the paperbank of another library (another user of a shared host). A server too old to name its library counts as ours."""
    with socket.socket() as sock:
        sock.settimeout(1)
        if sock.connect_ex(("127.0.0.1", port)) != 0:
            return None
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/api/ping", timeout=3) as r:
            answer = json.load(r)
        ours = answer.get("service") == "paperbank" and root in (None, answer.get("root", root))
        return "paperbank" if ours else "other"
    except Exception:
        return "other"


class Loads:
    """Browser page loads per port, shared by every port the process listens on."""

    def __init__(self) -> None:
        self.counts: dict[int, int] = {}
        self.changed = threading.Condition()

    def add(self, port: int) -> None:
        with self.changed:
            self.counts[port] = self.counts.get(port, 0) + 1
            self.changed.notify_all()

    def wait(self, port: int, after: int, seconds: float) -> bool:
        with self.changed:
            return self.changed.wait_for(lambda: self.counts.get(port, 0) > after, timeout=seconds)


def page_load(handler: BaseHTTPRequestHandler) -> bool:
    dest = handler.headers.get("Sec-Fetch-Dest")
    if dest:
        return dest in ("document", "iframe")
    return "text/html" in (handler.headers.get("Accept") or "")


def make_handler(store: Store, loads: Loads | None = None):
    loads = loads or Loads()
    held: list = []
    pictures = PagePictures(store.root, lambda paper: store.paper_dir(paper) / "paper.pdf")

    def open_index():
        """On a network filesystem SQLite rebuilds a database's shared WAL index whenever its last connection closes, and connections that open together then wait seconds for each other. One idle connection held for the server's life keeps that index alive, so each request's own connection opens in milliseconds."""
        if not held:
            keeper = index_mod.connect(store.index_path, readonly=True)
            keeper.execute("SELECT 1 FROM papers LIMIT 1").fetchall()
            held.append(keeper)
        return index_mod.connect(store.index_path, readonly=True)

    if not store.index_path.exists():
        index_mod.connect(store.index_path).close()  # a new library: an empty index, so the reader answers before the first ingest
    open_index().close()

    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"
        page_pictures = pictures

        def log_message(self, *args) -> None:
            return

        def cors(self) -> None:
            origin = self.headers.get("Origin")
            if origin in APP_ORIGINS:
                self.send_header("Access-Control-Allow-Origin", origin)
                self.send_header("Access-Control-Expose-Headers", "Content-Range, Accept-Ranges, Content-Length")
                self.send_header("Vary", "Origin")

        def do_OPTIONS(self) -> None:
            self.send_response(204)
            self.cors()
            self.send_header("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE")
            self.send_header("Access-Control-Allow-Headers", "Content-Type, X-Filename, Range")
            self.send_header("Access-Control-Max-Age", "86400")
            self.end_headers()

        def send(self, code: int, body: bytes, kind: str, cache: str = "no-store") -> None:
            self.send_response(code)
            self.cors()
            self.send_header("Content-Type", kind)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", cache)
            self.end_headers()
            self.wfile.write(body)

        def send_pdf(self, path) -> None:
            """A paper's bytes never change (its id is their sha256): cached for good, and served in ranges so pdf.js draws the first page before the whole file has arrived. Only the asked range is read from disk."""
            size = path.stat().st_size
            wanted = re.fullmatch(r"bytes=(\d*)-(\d*)", self.headers.get("Range") or "")
            if not wanted or not (wanted[1] or wanted[2]):
                self.send_response(200)
                start, end = 0, size - 1
            else:
                if wanted[1]:
                    start = int(wanted[1])
                    end = min(int(wanted[2]), size - 1) if wanted[2] else size - 1
                else:
                    start, end = max(0, size - int(wanted[2])), size - 1
                if start > end:
                    self.send_response(416)
                    self.cors()
                    self.send_header("Content-Range", f"bytes */{size}")
                    self.send_header("Content-Length", "0")
                    self.end_headers()
                    return
                self.send_response(206)
                self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
            self.cors()
            self.send_header("Content-Type", "application/pdf")
            self.send_header("Accept-Ranges", "bytes")
            self.send_header("Content-Length", str(end - start + 1))
            self.send_header("Cache-Control", "private, max-age=31536000, immutable")
            self.end_headers()
            with path.open("rb") as pdf:
                pdf.seek(start)
                self.wfile.write(pdf.read(end - start + 1))

        def json(self, data: object, code: int = 200) -> None:
            self.send(code, json.dumps(data, ensure_ascii=False).encode(), "application/json")

        def body(self) -> dict:
            raw = self.rfile.read(int(self.headers.get("Content-Length") or 0)) or b"{}"
            try:
                data = json.loads(raw)
            except json.JSONDecodeError:
                raise Refusal("bad_json", "a JSON request body", "send Content-Type: application/json") from None
            return data if isinstance(data, dict) else {}

        def reader_write(self, method: str) -> None:
            url = urlparse(self.path)
            args = {k: v[0] for k, v in parse_qs(url.query).items()}
            try:
                body = self.body()
                conn = open_index()
                try:
                    handled = reader.handle(self, method, url.path, args, body, store, conn)
                finally:
                    conn.close()
            except Refusal as refusal:
                return self.json({"ok": False, "error": refusal.as_dict()}, 400)
            if not handled:
                self.json({"ok": False, "error": {"code": "not_found", "missing": "a known path", "fix": "GET /"}}, 404)

        def do_PATCH(self) -> None:
            self.reader_write("PATCH")

        def do_DELETE(self) -> None:
            self.reader_write("DELETE")

        def do_POST(self) -> None:
            url = urlparse(self.path)
            if url.path in ("/api/files", "/api/inbox", "/api/bundle"):
                try:
                    if url.path == "/api/inbox":
                        return dropin.receive(self, store)
                    if url.path == "/api/bundle":
                        return reader.receive_bundle(self, store)
                    return reader.upload(self, store)
                except Refusal as refusal:
                    self.close_connection = True
                    return self.json({"ok": False, "error": refusal.as_dict()}, 400)
            if url.path not in ("/api/open-port", "/api/open-port/wait"):
                return self.reader_write("POST")
            body = self.body()
            if url.path == "/api/open-port":
                server = ThreadingHTTPServer(("127.0.0.1", 0), type(self))
                server.daemon_threads = True
                threading.Thread(target=server.serve_forever, daemon=True).start()
                port = server.server_address[1]
                return self.json({"port": port, "loads": loads.counts.get(port, 0)})
            if url.path == "/api/open-port/wait":
                ms = min(float(body.get("ms", 0)), 30000.0)
                return self.json({"loaded": loads.wait(int(body["port"]), int(body.get("after", 0)), ms / 1000)})
            self.json({"ok": False, "error": {"code": "not_found", "missing": "a known path", "fix": "GET /"}}, 404)

        def do_GET(self) -> None:
            if page_load(self):
                loads.add(self.server.server_address[1])
            url = urlparse(self.path)
            args = {k: v[0] for k, v in parse_qs(url.query).items()}
            if url.path == "/api/events":
                after = args.get("after") or self.headers.get("Last-Event-ID")
                return reader.events(self, store, int(after) if after else None, args.get("client"))
            if url.path == "/go" and args.get("to", "").startswith("https://"):
                self.send_response(302)
                self.send_header("Location", args["to"])
                self.send_header("Content-Length", "0")
                return self.end_headers()
            try:
                conn = open_index()
                try:
                    self.route(url.path, args, conn)
                finally:
                    conn.close()
            except Refusal as refusal:
                self.json({"ok": False, "error": refusal.as_dict()}, 400)

        def route(self, path: str, args: dict, conn) -> None:
            if reader.handle(self, "GET", path, args, {}, store, conn):
                return None
            if path == "/api/ping":
                return self.json({"service": "paperbank", "version": __version__, "reader": READER_VERSION, "root": str(store.root), "loads": loads.counts.get(self.server.server_address[1], 0),
                                  "apps": reader.apps(self.server.server_address[1])})
            if path == "/api/filter":
                return self.json(search_mod.filter_papers(conn, json.loads(args.get("q", "{}")), 200))
            if path == "/api/search":
                return self.json(search_mod.search_pages(conn, args.get("q", ""), {}, 50, bool(args.get("exact"))))
            ids = [r[0] for r in conn.execute("SELECT id FROM papers")]
            if path.startswith("/api/show/"):
                paper = resolve_prefix(path.rsplit("/", 1)[1], ids)
                folder = store.paper_dir(paper)
                record = read_json(folder / "record.json") or {}
                if record.get("csl"):
                    record["csl"] = csl_mod.tidy(record["csl"])
                return self.json({"record": record,
                                  "analysis": read_json(folder / "analysis.json")})
            if path.startswith("/pdf/"):
                paper = resolve_prefix(path.rsplit("/", 1)[1], ids)
                return self.send_pdf(store.paper_dir(paper) / "paper.pdf")
            wanted = re.fullmatch(r"/pages/([0-9a-f]+)/([1-9][0-9]*)\.jpg", path)
            if wanted:
                paper = resolve_prefix(wanted[1], ids)
                pages = conn.execute("SELECT total_pages FROM papers WHERE id = ?", (paper,)).fetchone()[0]
                picture = pictures.get(paper, int(wanted[2]), pages)
                return self.send(200, picture.read_bytes(), "image/jpeg", cache="private, max-age=31536000, immutable")
            self.json({"ok": False, "error": {"code": "not_found", "missing": "a known path", "fix": "GET /"}}, 404)

    return Handler


def serve_forever(store: Store, port: int) -> None:
    handler = make_handler(store)
    server = ThreadingHTTPServer(("127.0.0.1", port), handler)
    server.daemon_threads = True
    sweep = threading.Timer(1.0, lambda: handler.page_pictures.sweep(store.library_ids()))
    sweep.daemon = True
    sweep.start()
    threading.Thread(target=index_mod.refresh, args=(store,), daemon=True).start()
    server.serve_forever()


def ensure(store: Store, port: int) -> dict:
    state = port_answers(port, str(store.root))
    if state == "paperbank":
        return {"port": port, "state": "already-running"}
    if state == "other":
        raise Refusal("port_taken", f"a free port (another service answers on {port})",
                      "set \"port\" in the paperbank config to a free port, e.g. 8891")
    log = (store.root / "log" / "serve.log").open("a", encoding="utf-8")
    proc = subprocess.Popen([sys.executable, "-m", "paperbank.cli.main", "serve", "--port", str(port)],
                            stdin=subprocess.DEVNULL, stdout=log, stderr=log, **detached())
    return {"port": port, "state": "started", "pid": proc.pid}
