"""`paperbank connect <ssh-host>`, run on your own machine, after folio's `folio connect`: over ssh it starts or finds `paperbank serve` on the host, forwards its port here, and opens the reader in this machine's browser. No VS Code, no ssh config, no opener; Ctrl-C closes the forward."""

from __future__ import annotations

import json
import socket
import subprocess
import time
import urllib.request
import webbrowser

from ..refusal import Refusal

REACH_S = 20.0


def remote_command(port: int | None) -> str:
    serve = "paperbank serve --ensure" + (f" --port {port}" if port else "")
    return f"bash -lc '{serve}'"


def served_port(text: str) -> int | None:
    """The port in the envelope `paperbank serve --ensure` printed on the host, among whatever the login shell printed."""
    for line in reversed(text.splitlines()):
        try:
            envelope = json.loads(line)
        except ValueError:
            continue
        if isinstance(envelope, dict) and envelope.get("ok") and isinstance(envelope.get("data"), dict):
            return envelope["data"].get("port")
    return None


def forward_args(host: str, remote: int, local: int) -> list[str]:
    return ["ssh", "-N", "-o", "ExitOnForwardFailure=yes", "-o", "ServerAliveInterval=30", "-L", f"{local}:127.0.0.1:{remote}", host]


def local_port(wanted: int) -> int:
    with socket.socket() as probe:
        try:
            probe.bind(("127.0.0.1", wanted))
        except OSError:
            probe.bind(("127.0.0.1", 0))
        return probe.getsockname()[1]


def reader_answers(port: int, ssh: subprocess.Popen) -> bool:
    deadline = time.monotonic() + REACH_S
    while time.monotonic() < deadline and ssh.poll() is None:
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{port}/api/ping", timeout=2) as answer:
                if json.load(answer).get("service") == "paperbank":
                    return True
        except (OSError, ValueError):
            pass
        time.sleep(0.4)
    return False


def cmd_connect(args) -> int:
    print(f"asking {args.host} for its paperbank reader")
    asked = subprocess.run(["ssh", "-o", "LogLevel=ERROR", args.host, remote_command(args.port)], stdin=subprocess.DEVNULL, capture_output=True, text=True)
    remote = served_port(asked.stdout)
    if remote is None:
        raise Refusal("no_reader_on_host", f"a paperbank serve on {args.host}; it answered:\n{asked.stdout}{asked.stderr}",
                      f"ssh {args.host} paperbank serve --ensure  (and read what it prints)")
    local = args.local_port or local_port(remote)
    ssh = subprocess.Popen(forward_args(args.host, remote, local), stdin=subprocess.DEVNULL)
    try:
        if not reader_answers(local, ssh):
            ssh.terminate()
            raise Refusal("forward_not_answering", f"the reader on local port {local} (forwarded to {args.host} port {remote})",
                          f"paperbank connect {args.host} --local-port <a free port>")
        url = f"http://localhost:{local}/"
        if not args.no_open:
            webbrowser.open(url)
        print(f"{'opened' if not args.no_open else 'open'} {url} (forwarded to {args.host} port {remote}); Ctrl-C closes the forward")
        code = ssh.wait()
    except KeyboardInterrupt:
        ssh.terminate()
        ssh.wait()
        print("forward closed")
        return 0
    print(f"the ssh forward to {args.host} ended (exit {code}); run paperbank connect {args.host} again")
    return 1
