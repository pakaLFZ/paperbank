"""`paperbank connect`, run on the user's machine: the host's answer is read, the forward is built, and a forward whose reader answers is reported and closed when ssh ends. ssh is a fake; no real host is reached."""

from __future__ import annotations

import json
import os
import threading
from argparse import Namespace
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import pytest

from paperbank.cli import connect


def test_the_port_is_read_past_what_the_login_shell_prints():
    printed = 'Welcome to the cluster\r\n{"ok": true, "command": "serve", "data": {"port": 8890, "state": "started"}, "warnings": []}\n'
    assert connect.served_port(printed) == 8890
    assert connect.served_port("bash: paperbank: command not found\n") is None


def test_the_host_is_asked_through_a_login_shell_and_the_forward_stays_on_loopback():
    assert connect.remote_command(None) == "bash -lc 'paperbank serve --ensure'"
    assert connect.remote_command(8891) == "bash -lc 'paperbank serve --ensure --port 8891'"
    assert connect.forward_args("me@host", 8890, 18890)[-3:] == ["-L", "18890:127.0.0.1:8890", "me@host"]


@pytest.mark.skipif(os.name == "nt", reason="the fake program is a shell script")
def test_a_forward_whose_reader_answers_is_opened_and_its_end_reported(monkeypatch, capsys, tmp_path):
    class Ping(BaseHTTPRequestHandler):
        def do_GET(self):
            self.send_response(200)
            self.end_headers()
            self.wfile.write(json.dumps({"service": "paperbank", "reader": 3}).encode())

        def log_message(self, *args):
            pass

    reader = ThreadingHTTPServer(("127.0.0.1", 0), Ping)
    threading.Thread(target=reader.serve_forever, daemon=True).start()
    fake_ssh = tmp_path / "ssh"
    fake_ssh.write_text('#!/bin/sh\ncase "$*" in *-N*) sleep 1 ;; *) echo \'{"ok": true, "data": {"port": 8890}}\' ;; esac\n')
    fake_ssh.chmod(0o755)
    monkeypatch.setenv("PATH", f"{tmp_path}:/usr/bin:/bin")
    opened = []
    monkeypatch.setattr(connect.webbrowser, "open", opened.append)
    port = reader.server_address[1]
    code = connect.cmd_connect(Namespace(host="me@host", port=None, local_port=port, no_open=False))
    reader.shutdown()
    out = capsys.readouterr().out
    assert code == 1 and opened == [f"http://localhost:{port}/"]
    assert f"opened http://localhost:{port}/ (forwarded to me@host port 8890)" in out and "run paperbank connect me@host again" in out
