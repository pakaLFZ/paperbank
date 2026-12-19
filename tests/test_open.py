"""paperbank open: VS Code's command-line socket protocol (vscode.py) and serve's fresh ports and page-load counts.

Tests point XDG_RUNTIME_DIR and VSCODE_IPC_HOOK_CLI at a temp folder with fake sockets; never the user's real ones.
"""

from __future__ import annotations

import http.client
import json
import os
import shutil
import socket
import tempfile
import threading
import time
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path

import pytest

from paperbank import index, serve, vscode


def fake_vscode(path, status=b"200 OK"):
    """A socket that answers one request like VS Code and keeps what it received."""
    got = []
    sock = socket.socket(socket.AF_UNIX)
    sock.bind(str(path))
    sock.listen(4)

    def run():
        while True:
            try:
                conn, _ = sock.accept()
            except OSError:
                return
            with conn:
                data = b""
                while b"\r\n\r\n" not in data:
                    data += conn.recv(4096)
                head, body = data.split(b"\r\n\r\n", 1)
                size = int([l for l in head.split(b"\r\n") if l.lower().startswith(b"content-length")][0].split(b":")[1])
                while len(body) < size:
                    body += conn.recv(4096)
                got.append(json.loads(body))
                conn.sendall(b"HTTP/1.1 " + status + b"\r\nContent-Length: 0\r\n\r\n")

    threading.Thread(target=run, daemon=True).start()
    return sock, got


@pytest.fixture
def socket_dir():
    """A folder short enough for Unix sockets: macOS caps a socket's path at 104 bytes, and pytest's tmp_path there is longer."""
    path = Path(tempfile.mkdtemp(prefix="pb-", dir="/tmp" if os.path.isdir("/tmp") else None))
    yield path
    shutil.rmtree(path, ignore_errors=True)


def dead(path):
    sock = socket.socket(socket.AF_UNIX)
    sock.bind(str(path))
    sock.close()


def test_request_and_answer_follow_vscode():
    message = vscode.open_request(["http://127.0.0.1:9/pdf/ab"])
    assert message.startswith(b"POST / HTTP/1.1\r\n") and message.endswith(b'{"type": "openExternal", "uris": ["http://127.0.0.1:9/pdf/ab"]}')
    assert vscode.accepted(b"HTTP/1.1 200 OK\r\n\r\n") and not vscode.accepted(b"HTTP/1.1 403 Forbidden\r\n")


@pytest.mark.skipif(not hasattr(socket, "AF_UNIX"), reason="VS Code's sockets are Unix sockets")
def test_inherited_socket_first_then_newest(socket_dir):
    for name in ("vscode-ipc-a.sock", "vscode-ipc-b.sock"):
        dead(socket_dir / name)
        time.sleep(0.02)
    order = vscode.sockets({"VSCODE_IPC_HOOK_CLI": str(socket_dir / "vscode-ipc-a.sock"), "XDG_RUNTIME_DIR": str(socket_dir)})
    assert order == [str(socket_dir / "vscode-ipc-a.sock"), str(socket_dir / "vscode-ipc-b.sock")]


@pytest.mark.skipif(not hasattr(socket, "AF_UNIX"), reason="VS Code's sockets are Unix sockets")
def test_dead_inherited_socket_falls_through_to_a_live_one(socket_dir):
    dead(socket_dir / "vscode-ipc-old.sock")
    live, got = fake_vscode(socket_dir / "vscode-ipc-live.sock")
    try:
        env = {"VSCODE_IPC_HOOK_CLI": str(socket_dir / "vscode-ipc-old.sock"), "XDG_RUNTIME_DIR": str(socket_dir)}
        assert vscode.open_in_editor("http://127.0.0.1:9/pdf/ab", env) == str(socket_dir / "vscode-ipc-live.sock")
    finally:
        live.close()
    assert got == [{"type": "openExternal", "uris": ["http://127.0.0.1:9/pdf/ab"]}]


@pytest.mark.skipif(not hasattr(socket, "AF_UNIX"), reason="VS Code's sockets are Unix sockets")
def test_a_refusal_stops_the_walk(socket_dir):
    other, other_got = fake_vscode(socket_dir / "vscode-ipc-older.sock")
    time.sleep(0.02)
    refuses, _ = fake_vscode(socket_dir / "vscode-ipc-newer.sock", status=b"403 Forbidden")
    try:
        assert vscode.open_in_editor("http://127.0.0.1:9/", {"XDG_RUNTIME_DIR": str(socket_dir)}) is None
    finally:
        other.close()
        refuses.close()
    assert other_got == []


def test_no_socket_means_no_open(tmp_path):
    assert vscode.open_in_editor("http://127.0.0.1:9/", {"XDG_RUNTIME_DIR": str(tmp_path / "none")}) is None


def post(port, path, body):
    request = urllib.request.Request(f"http://127.0.0.1:{port}{path}", json.dumps(body).encode(),
                                     {"Content-Type": "application/json"})
    with urllib.request.urlopen(request, timeout=10) as answer:
        return json.load(answer)


def get(port, headers):
    try:
        urllib.request.urlopen(urllib.request.Request(f"http://127.0.0.1:{port}/api/ping", headers=headers), timeout=5).read()
    except Exception:
        pass


def test_go_sends_the_browser_on_to_an_https_page_only(lib):
    index.refresh(lib)
    held = ThreadingHTTPServer(("127.0.0.1", 0), serve.make_handler(lib))
    threading.Thread(target=held.serve_forever, daemon=True).start()
    try:
        connection = http.client.HTTPConnection("127.0.0.1", held.server_address[1], timeout=5)
        connection.request("GET", "/go?to=https%3A%2F%2Fdoi.org%2F10.1%2Fa")
        answer = connection.getresponse()
        assert answer.status == 302 and answer.getheader("Location") == "https://doi.org/10.1/a"
        answer.read()
        connection.request("GET", "/go?to=javascript%3Aalert(1)")
        assert connection.getresponse().status == 404
    finally:
        held.shutdown()


def test_fresh_port_counts_browser_page_loads_only(lib):
    held = ThreadingHTTPServer(("127.0.0.1", 0), serve.make_handler(lib))
    threading.Thread(target=held.serve_forever, daemon=True).start()
    try:
        port = held.server_address[1]
        fresh = post(port, "/api/open-port", {})
        assert fresh["port"] != port and fresh["loads"] == 0
        get(fresh["port"], {"Accept": "application/json"})
        assert post(port, "/api/open-port/wait", {"port": fresh["port"], "after": 0, "ms": 200}) == {"loaded": False}
        get(fresh["port"], {"Sec-Fetch-Dest": "document"})
        assert post(port, "/api/open-port/wait", {"port": fresh["port"], "after": 0, "ms": 2000}) == {"loaded": True}
    finally:
        held.shutdown()
