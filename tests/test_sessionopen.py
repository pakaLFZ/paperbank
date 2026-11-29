"""The plain-ssh open through `folio opener` (sessionopen.py): a fake opener on a free loopback port, never the user's real channel."""

from __future__ import annotations

import json
import socket
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from paperbank import sessionopen


def fake_opener(token):
    asked = []

    class Handler(BaseHTTPRequestHandler):
        def do_POST(self):
            body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            asked.append(body)
            self.send_response(200 if self.path == "/open" and body.get("token") == token else 403)
            self.end_headers()

        def log_message(self, *args):
            pass

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server, asked


def free_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def test_plain_ssh_only_outside_vscode():
    assert sessionopen.plain_ssh({"SSH_CONNECTION": "1 2 3 22"})
    assert sessionopen.plain_ssh({"SSH_TTY": "/dev/pts/1"})
    assert not sessionopen.plain_ssh({"SSH_CONNECTION": "1 2 3 22", "VSCODE_IPC_HOOK_CLI": "/run/x.sock"})
    assert not sessionopen.plain_ssh({"SSH_CONNECTION": "1 2 3 22", "TERM_PROGRAM": "vscode"})
    assert not sessionopen.plain_ssh({})


def test_opens_localhost_address_with_the_secret():
    server, asked = fake_opener("s3cret")
    opener = {
        "port": server.server_address[1],
        "token": "s3cret",
    }
    assert sessionopen.open_through_session("http://127.0.0.1:8890/read/ab", opener) == "http://localhost:8890/read/ab"
    assert asked == [{"token": "s3cret", "url": "http://localhost:8890/read/ab"}]
    server.shutdown()


def test_refused_or_absent_channel_gives_none():
    server, _ = fake_opener("s3cret")
    wrong = {
        "port": server.server_address[1],
        "token": "other",
    }
    assert sessionopen.open_through_session("http://127.0.0.1:8890/", wrong) is None
    server.shutdown()
    nobody = {
        "port": free_port(),
        "token": "s3cret",
    }
    assert sessionopen.open_through_session("http://127.0.0.1:8890/", nobody) is None


def test_read_opener_needs_port_and_token(tmp_path):
    path = tmp_path / "opener.json"
    path.write_text('{"port": 42029, "token": "abc"}')
    assert sessionopen.read_opener(path) == {"port": 42029, "token": "abc"}
    path.write_text('{"port": 42029}')
    assert sessionopen.read_opener(path) is None
    assert sessionopen.read_opener(tmp_path / "missing.json") is None
