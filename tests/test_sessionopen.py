"""The plain-ssh open through `folio opener` (sessionopen.py): a fake opener on a free loopback port, never the user's real channel."""

from __future__ import annotations

import json
import re
import socket
import threading
from argparse import Namespace
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import pytest

from paperbank import sessionopen, vscode
from paperbank.cli import library, main, requests, terminal
from paperbank.refusal import Refusal

FOLIO_OPENABLE = re.compile(r"^http://(localhost|127\.0\.0\.1):\d+(/[^\s]*)?$")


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


@pytest.fixture
def plain_ssh_terminal(monkeypatch, tmp_path):
    monkeypatch.delenv("VSCODE_IPC_HOOK_CLI", raising=False)
    monkeypatch.delenv("TERM_PROGRAM", raising=False)
    monkeypatch.setenv("SSH_CONNECTION", "10.0.0.1 50000 10.0.0.2 22")
    monkeypatch.setattr(sessionopen, "opener_file", lambda: tmp_path / "opener.json")
    monkeypatch.setattr(library, "ready_serve", lambda store, port: {"state": "already-running"})
    monkeypatch.setattr(requests, "ready_serve", lambda store, port: {"state": "already-running"})

    def no_vscode(*args, **kwargs):
        raise AssertionError("VS Code was asked from a plain ssh terminal")

    monkeypatch.setattr(vscode, "open_all", no_vscode)
    monkeypatch.setattr(vscode, "open_in_editor", no_vscode)
    return tmp_path / "opener.json"


def channel(path, server, token="s3cret"):
    settings = {
        "port": server.server_address[1],
        "token": token,
    }
    path.write_text(json.dumps(settings))


def test_a_page_elsewhere_goes_through_the_reader_as_an_address_folio_opener_accepts():
    address = sessionopen.through_reader(8890, "https://doi.org/10.1021/jacs.5b00001?x=1&y=2")
    assert FOLIO_OPENABLE.match(address)
    assert address == "http://127.0.0.1:8890/go?to=https%3A%2F%2Fdoi.org%2F10.1021%2Fjacs.5b00001%3Fx%3D1%26y%3D2"


def test_request_open_in_plain_ssh_sends_every_publisher_page_through_the_opener(lib, plain_ssh_terminal):
    server, asked = fake_opener("s3cret")
    channel(plain_ssh_terminal, server)
    papers = []
    for doi, work in (("10.1/a", "W1"), (None, "W2")):
        paper = {
            "openalex": work,
            "doi": doi,
            "title": work,
            "year": 2020,
            "reason": None,
            "added": "2026-12-03",
        }
        papers.append(paper)
    batch = {
        "batch": "b",
        "created": "2026-12-03",
        "note": None,
        "papers": papers,
    }
    (lib.root / "requests").mkdir()
    (lib.root / "requests" / "b.json").write_text(json.dumps(batch))
    done = requests.cmd_request(Namespace(action="open", batch="b", works=[], limit=50))
    server.shutdown()
    assert done["through"] == "your ssh session" and done["urls"] == ["https://doi.org/10.1/a", "https://openalex.org/W2"]
    assert [a["url"] for a in asked] == ["http://localhost:8890/go?to=https%3A%2F%2Fdoi.org%2F10.1%2Fa",
                                         "http://localhost:8890/go?to=https%3A%2F%2Fopenalex.org%2FW2"]


def test_open_in_plain_ssh_without_a_channel_refuses_with_the_setup(lib, plain_ssh_terminal):
    with pytest.raises(Refusal) as refused:
        library.cmd_open(Namespace(id=None, page=None, port=None))
    assert refused.value.code == "no_session_opener"
    assert "LocalForward 8890 127.0.0.1:8890" in refused.value.fix and "RemoteForward" in refused.value.fix


def browser_loads(monkeypatch, loaded):
    monkeypatch.setattr(library, "ask_get", lambda port, path: {"service": "paperbank", "loads": 0})
    monkeypatch.setattr(library, "ask_server", lambda port, path, body, timeout=40: {"port": 1, "loads": 0, "loaded": loaded})


def test_open_in_plain_ssh_opens_the_reader_through_the_opener(lib, plain_ssh_terminal, monkeypatch):
    browser_loads(monkeypatch, True)
    server, asked = fake_opener("s3cret")
    channel(plain_ssh_terminal, server)
    done = library.cmd_open(Namespace(id=None, page=None, port=None))
    server.shutdown()
    assert done["opened"] == "through your ssh session" and asked[0]["url"] == "http://localhost:8890/"


def test_vscode_terminal_with_no_window_falls_back_to_the_opener(lib, plain_ssh_terminal, monkeypatch):
    monkeypatch.setenv("TERM_PROGRAM", "vscode")
    monkeypatch.setattr(vscode, "open_in_editor", lambda url: None)
    browser_loads(monkeypatch, True)
    server, asked = fake_opener("s3cret")
    channel(plain_ssh_terminal, server)
    done = library.cmd_open(Namespace(id=None, page=None, port=None))
    server.shutdown()
    assert done["opened"] == "through your ssh session" and asked[0]["url"] == "http://localhost:8890/"



def test_why_unopened_tells_no_settings_no_channel_and_a_silent_channel(tmp_path, monkeypatch):
    monkeypatch.setattr(sessionopen, "opener_file", lambda: tmp_path / "opener.json")
    assert "no ~/.folio/opener.json" in sessionopen.why_unopened()
    assert "carries no channel" in sessionopen.why_unopened({"port": free_port(), "token": "s"})
    with socket.socket() as silent:
        silent.bind(("127.0.0.1", 0))
        silent.listen()
        assert "does not answer" in sessionopen.why_unopened({"port": silent.getsockname()[1], "token": "s"})


def test_a_person_in_a_terminal_gets_the_link_first_then_why_and_the_setup(lib, plain_ssh_terminal, monkeypatch, capsys):
    monkeypatch.setattr(terminal.sys.stdout, "isatty", lambda: True)
    with socket.socket() as silent:
        silent.bind(("127.0.0.1", 0))
        silent.listen()
        channel_settings = {
            "port": silent.getsockname()[1],
            "token": "s3cret",
        }
        plain_ssh_terminal.write_text(json.dumps(channel_settings))
        assert main.main(["open"]) == 2
    lines = capsys.readouterr().out.splitlines()
    assert lines[0] == "http://localhost:8890/"
    assert "does not answer" in lines[1] and "the link above opens the reader" in lines[1]
    assert lines[2].startswith("  to fix: on your machine run `paperbank connect ")
    assert "    LocalForward 8890 127.0.0.1:8890" in lines and f"    RemoteForward {channel_settings['port']} 127.0.0.1:4329" in lines


def test_a_person_in_a_terminal_is_told_the_reader_opened(lib, plain_ssh_terminal, monkeypatch, capsys):
    monkeypatch.setattr(terminal.sys.stdout, "isatty", lambda: True)
    browser_loads(monkeypatch, True)
    server, asked = fake_opener("s3cret")
    channel(plain_ssh_terminal, server)
    assert main.main(["open"]) == 0
    server.shutdown()
    assert capsys.readouterr().out.splitlines() == ["http://localhost:8890/", "  opened the reader in your own browser through your ssh session"]


def test_a_pipe_keeps_the_json_envelope(lib, plain_ssh_terminal, capsys):
    assert main.main(["open"]) == 2
    assert json.loads(capsys.readouterr().out)["error"]["links"] == ["http://localhost:8890/"]


def test_an_opened_page_that_never_loads_is_not_called_opened_and_names_the_missing_forward(lib, plain_ssh_terminal, monkeypatch):
    browser_loads(monkeypatch, False)
    server, _ = fake_opener("s3cret")
    channel(plain_ssh_terminal, server)
    with pytest.raises(Refusal) as refused:
        library.cmd_open(Namespace(id=None, page=None, port=None))
    server.shutdown()
    assert refused.value.code == "not_loaded" and "does not forward port 8890" in refused.value.missing
    assert "LocalForward 8890 127.0.0.1:8890" in refused.value.fix and refused.value.given["links"] == ["http://localhost:8890/"]
