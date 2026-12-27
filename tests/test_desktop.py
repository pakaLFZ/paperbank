"""The desktop app's server side: navigation by agents, app presence, CORS for byte ranges, the MCP server, and
bundles that move papers whole between two libraries (spec/app/desktop.md)."""

import json
import os
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

from paperbank import index as index_mod
from paperbank import transfer
from paperbank.notes import routes
from paperbank.store import Store
from test_notes import HIGHLIGHT, filled, http  # noqa: F401  (fixtures)


def first_paper(http):
    code, lib = http("GET", "/api/library")
    return lib["papers"][0]["id"]


def test_navigate_reaches_a_desktop_app(http):
    paper = first_paper(http)
    stream = urllib.request.urlopen(http.base + "/api/events?client=desktop", timeout=10)
    for _ in range(100):
        if http("GET", "/api/ping")[1]["apps"] == 1:
            break
        time.sleep(0.05)
    code, moved = http("POST", "/api/navigate", {"paper": paper[:8], "page": 2})
    assert code == 200 and moved["path"] == f"/read/{paper}?page=2" and moved["apps"] == 1
    line = b""
    while not line.startswith(b"data:"):
        line = stream.readline()
    event = json.loads(line[5:])
    assert event["kind"] == "navigate" and event["message"] == moved["path"]
    stream.close()
    code, refused = http("POST", "/api/navigate", {"paper": paper, "page": 0})
    assert code == 400 and refused["error"]["code"] == "bad_navigate"
    code, home = http("POST", "/api/navigate", {})
    assert code == 200 and home["path"] == "/"


def test_the_desktop_origin_reads_byte_ranges(http):
    paper = first_paper(http)
    request = urllib.request.Request(f"{http.base}/pdf/{paper}", headers={"Origin": "http://tauri.localhost", "Range": "bytes=0-9"})
    with urllib.request.urlopen(request, timeout=10) as answer:
        exposed = answer.headers["Access-Control-Expose-Headers"]
        assert answer.headers["Access-Control-Allow-Origin"] == "http://tauri.localhost"
        assert "Content-Range" in exposed and "Accept-Ranges" in exposed


def test_mcp_serves_the_cli_as_tools(filled):
    src = str(Path(transfer.__file__).parents[1])
    env = {**os.environ, "PYTHONPATH": src + os.pathsep + os.environ.get("PYTHONPATH", "")}
    asked = [
        {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2025-06-18"}},
        {"jsonrpc": "2.0", "method": "notifications/initialized"},
        {"jsonrpc": "2.0", "id": 2, "method": "tools/list"},
        {"jsonrpc": "2.0", "id": 3, "method": "tools/call", "params": {"name": "filter", "arguments": {"query": {}, "fields": "id,title"}}},
        {"jsonrpc": "2.0", "id": 4, "method": "tools/call", "params": {"name": "show", "arguments": {"id": "f" * 12}}},
    ]
    done = subprocess.run([sys.executable, "-m", "paperbank.cli.main", "mcp"], input="\n".join(map(json.dumps, asked)) + "\n",
                          capture_output=True, text=True, env=env, timeout=300)
    replies = [json.loads(line) for line in done.stdout.splitlines()]
    assert [r["id"] for r in replies] == [1, 2, 3, 4]
    assert replies[0]["result"]["serverInfo"]["name"] == "paperbank"
    assert {"search", "read", "open", "notes_reply", "paperbank"} <= {t["name"] for t in replies[1]["result"]["tools"]}
    envelope = json.loads(replies[2]["result"]["content"][0]["text"])
    assert envelope["ok"] and "Alpha" in json.dumps(envelope["data"])
    assert replies[3]["result"]["isError"] is True


def test_a_bundle_moves_a_paper_whole_and_twice_changes_nothing(http, filled, tmp_path):
    paper = first_paper(http)
    code, note = http("POST", "/api/notes", {**HIGHLIGHT, "paper": paper, "body": "why this matters"})
    assert code == 200
    code, _ = http("POST", f"/api/notes/{note['id']}/messages", {"body": "a reply"})
    with urllib.request.urlopen(f"{http.base}/api/bundle?ids={paper[:10]}", timeout=10) as answer:
        data = answer.read()
    other = Store(tmp_path / "other")
    other.init()
    notes = routes.notes_for(other)
    try:
        first = transfer.import_bundle(other, notes, routes.files_root(other), data)
        assert first["added"] == [paper] and first["notes_added"] == 1 and first["replies_added"] == 1
        assert (other.paper_dir(paper) / "paper.pdf").read_bytes() == (filled.paper_dir(paper) / "paper.pdf").read_bytes()
        conn = index_mod.connect(other.index_path, readonly=True)
        assert conn.execute("SELECT COUNT(*) FROM papers").fetchone()[0] == 1
        conn.close()
        again = transfer.import_bundle(other, notes, routes.files_root(other), data)
        assert again == {"added": [], "already_here": [paper], "notes_added": 0, "replies_added": 0}
    finally:
        notes.close()


def test_a_bundle_whose_pdf_is_not_its_id_is_refused(http, filled, tmp_path):
    import io
    import tarfile

    from paperbank.refusal import Refusal

    out = io.BytesIO()
    with tarfile.open(fileobj=out, mode="w") as tar:
        transfer.add_bytes(tar, f"papers/{'a' * 64}/paper.pdf", b"not that paper")
    other = Store(tmp_path / "other")
    other.init()
    notes = routes.notes_for(other)
    try:
        try:
            transfer.import_bundle(other, notes, routes.files_root(other), out.getvalue())
        except Refusal as refusal:
            assert refusal.code == "bad_bundle"
        else:
            raise AssertionError("a bundle with a wrong PDF was filed")
        assert not other.paper_dir("a" * 64).exists()
    finally:
        notes.close()


def test_a_new_library_answers_before_its_first_ingest(tmp_path):
    from http.server import ThreadingHTTPServer
    import threading

    from paperbank import serve

    fresh = Store(tmp_path / "fresh")
    fresh.init()
    server = ThreadingHTTPServer(("127.0.0.1", 0), serve.make_handler(fresh))
    server.daemon_threads = True
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{server.server_address[1]}/api/ping", timeout=10) as answer:
            assert json.load(answer)["service"] == "paperbank"
        with urllib.request.urlopen(f"http://127.0.0.1:{server.server_address[1]}/api/library", timeout=10) as answer:
            assert json.load(answer)["papers"] == []
    finally:
        server.shutdown()


def test_a_server_of_another_library_is_not_taken_for_this_one(http, filled, tmp_path):
    import pytest

    from paperbank import serve
    from paperbank.refusal import Refusal

    port = int(http.base.rsplit(":", 1)[1])
    assert serve.ensure(filled, port)["state"] == "already-running"
    other = Store(tmp_path / "other")
    other.init()
    with pytest.raises(Refusal) as refused:
        serve.ensure(other, port)
    assert refused.value.code == "port_taken"


def test_the_app_needs_the_reader_version_serve_reports():
    import re
    from pathlib import Path

    from paperbank import serve

    tunnel = (Path(__file__).resolve().parents[1] / "src-tauri" / "src" / "tunnel.rs").read_text()
    assert int(re.search(r"READER_NEEDED: u64 = (\d+);", tunnel)[1]) == serve.READER_VERSION


READER_REQUESTS = {6: "cite events files folders format inbox invitations library links notes notes-meta paper reading settings topics viewing zotero"}


def test_a_request_the_web_app_gains_raises_the_reader_version():
    """0.1.8 gained /api/links with the version left at 5, so the app found nothing to update on the host and the page failed."""
    import re

    from paperbank import serve

    api = (Path(__file__).resolve().parents[1] / "web" / "src" / "api.ts").read_text(encoding="utf-8")
    asked = " ".join(sorted(set(re.findall(r"[`\"]/api/([a-z-]+)", api))))
    assert READER_REQUESTS.get(serve.READER_VERSION) == asked, \
        "raise READER_VERSION (serve.py) and READER_NEEDED (tunnel.rs), then write the new version's requests here"
