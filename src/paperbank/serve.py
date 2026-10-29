"""Read-only HTTP view on 127.0.0.1: a search page, JSON endpoints and the PDFs.

  GET /api/ping                       {"service": "paperbank"}
  GET /api/filter?q=<filter json>     papers
  GET /api/search?q=<words>&exact=1   page hits
  GET /api/show/<id>                  record + analysis
  GET /pdf/<id>                       the PDF
  GET /                               a small search page
  POST /api/open-port                 {"port", "loads"}: a new loopback port no VS Code forward has seen, same app
  POST /api/open-port/wait            {"port", "after", "ms"} -> {"loaded"}: a browser page load beyond `after`

Page loads are counted per port (a GET with Sec-Fetch-Dest document or iframe, or without that header one that
accepts text/html), so `paperbank open` can tell a page that loaded from a forward that relays nothing (folio
spec/live/vscode-open.md).
"""

from __future__ import annotations

import html
import json
import socket
import subprocess
import sys
import threading
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

from . import index as index_mod
from . import search as search_mod
from .identity import resolve_prefix
from .refusal import Refusal
from .store import Store, read_json

PAGE = """<!doctype html><meta charset=utf-8><title>paperbank</title>
<style>body{{font:15px system-ui;max-width:900px;margin:2em auto;padding:0 1em}}input{{width:70%;font-size:15px}}
li{{margin:.6em 0}}small{{color:#666}}</style>
<form><input name=q value="{q}" placeholder="search pages"> <label><input type=checkbox name=exact value=1 {exact}>exact</label>
<button>search</button></form><ol>{rows}</ol>"""


def port_answers(port: int) -> str | None:
    """None if nothing listens; 'paperbank' if our server does; 'other' if something else holds the port."""
    with socket.socket() as sock:
        sock.settimeout(1)
        if sock.connect_ex(("127.0.0.1", port)) != 0:
            return None
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/api/ping", timeout=3) as r:
            return "paperbank" if json.load(r).get("service") == "paperbank" else "other"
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

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args) -> None:
            return

        def send(self, code: int, body: bytes, kind: str) -> None:
            self.send_response(code)
            self.send_header("Content-Type", kind)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def json(self, data: object, code: int = 200) -> None:
            self.send(code, json.dumps(data, ensure_ascii=False).encode(), "application/json")

        def do_POST(self) -> None:
            url = urlparse(self.path)
            body = json.loads(self.rfile.read(int(self.headers.get("Content-Length") or 0)) or b"{}")
            if url.path == "/api/open-port":
                server = ThreadingHTTPServer(("127.0.0.1", 0), type(self))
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
            try:
                conn = index_mod.connect(store.index_path, readonly=True)
                try:
                    self.route(url.path, args, conn)
                finally:
                    conn.close()
            except Refusal as refusal:
                self.json({"ok": False, "error": refusal.as_dict()}, 400)

        def route(self, path: str, args: dict, conn) -> None:
            if path == "/api/ping":
                return self.json({"service": "paperbank"})
            if path == "/api/filter":
                return self.json(search_mod.filter_papers(conn, json.loads(args.get("q", "{}")), 200))
            if path == "/api/search":
                return self.json(search_mod.search_pages(conn, args.get("q", ""), {}, 50, bool(args.get("exact"))))
            ids = [r[0] for r in conn.execute("SELECT id FROM papers")]
            if path.startswith("/api/show/"):
                paper = resolve_prefix(path.rsplit("/", 1)[1], ids)
                folder = store.paper_dir(paper)
                return self.json({"record": read_json(folder / "record.json"),
                                  "analysis": read_json(folder / "analysis.json")})
            if path.startswith("/pdf/"):
                paper = resolve_prefix(path.rsplit("/", 1)[1], ids)
                return self.send(200, (store.paper_dir(paper) / "paper.pdf").read_bytes(), "application/pdf")
            if path == "/":
                q = args.get("q", "")
                hits = search_mod.search_pages(conn, q, {}, 50, bool(args.get("exact"))) if q else []
                rows = "".join(
                    f"<li><a href='/pdf/{h['id']}#page={h['page']}'>{html.escape(h['title'] or h['id'][:12])}</a>"
                    f" <small>{h['year'] or ''} p. {h['page']}</small><br><small>{html.escape(h['snippet'])}</small>"
                    for h in hits)
                body = PAGE.format(q=html.escape(q), exact="checked" if args.get("exact") else "", rows=rows)
                return self.send(200, body.encode(), "text/html; charset=utf-8")
            self.json({"ok": False, "error": {"code": "not_found", "missing": "a known path", "fix": "GET /"}}, 404)

    return Handler


def serve_forever(store: Store, port: int) -> None:
    ThreadingHTTPServer(("127.0.0.1", port), make_handler(store)).serve_forever()


def ensure(store: Store, port: int) -> dict:
    state = port_answers(port)
    if state == "paperbank":
        return {"port": port, "state": "already-running"}
    if state == "other":
        raise Refusal("port_taken", f"a free port (another service answers on {port})",
                      "set \"port\" in the paperbank config to a free port, e.g. 8891")
    log = (store.root / "log" / "serve.log").open("a")
    proc = subprocess.Popen([sys.executable, "-m", "paperbank.cli.main", "serve", "--port", str(port)],
                            stdin=subprocess.DEVNULL, stdout=log, stderr=log, start_new_session=True)
    return {"port": port, "state": "started", "pid": proc.pid}
