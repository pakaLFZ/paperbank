"""What the desktop app asks of a host (hosting.py): which library is opened, and how an older reader is replaced."""

import json
import os
import signal
import socket
import subprocess
import sys
import threading
import time
from pathlib import Path

import pytest

from paperbank import __version__, hosting
from paperbank.portable import lock, unlock
from paperbank.refusal import Refusal
from paperbank.store import Store


@pytest.fixture
def home(tmp_path, monkeypatch):
    monkeypatch.setenv("HOME", str(tmp_path))
    monkeypatch.delenv("PAPERBANK_CONFIG", raising=False)
    return tmp_path


def library(root: Path, papers: int) -> Path:
    Store(root).init()
    for number in range(papers):
        (root / "library" / f"{number:02x}" / f"{number:064x}").mkdir(parents=True)
    return root.resolve()


def settings(home: Path, root: Path, port: int) -> Path:
    path = home / hosting.SETTINGS
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps({"root": str(root), "port": port, "engine": "pymupdf"}), encoding="utf-8")
    return path


def end(port: int) -> None:
    """Stops a reader that hosting.launch started from this process, whose child it is."""
    for server in hosting.running():
        if server.port == port:
            os.kill(server.process.pid, signal.SIGTERM)
            os.waitpid(server.process.pid, 0)


def free_port() -> int:
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        return probe.getsockname()[1]


def test_the_library_that_holds_papers_is_opened(home):
    empty = library(home / "Documents" / "paperbank", 0)
    mine = library(home / "work" / "papers", 3)
    assert hosting.choose(hosting.libraries(str(empty), [])).root == mine
    settings(home, library(home / "named", 1), 8890)
    assert hosting.choose(hosting.libraries(str(empty), [])).root == (home / "named").resolve()
    assert hosting.choose(hosting.libraries(str(mine), [])).root == mine


def test_a_library_on_a_disk_that_is_away_is_not_replaced_by_an_empty_one(home):
    settings(home, home / "disk" / "papers", 8890)
    with pytest.raises(Refusal) as refused:
        hosting.choose(hosting.libraries("", []))
    assert refused.value.code == "library_missing"
    assert not (home / "disk").exists()


def test_no_library_anywhere(home):
    assert hosting.choose(hosting.libraries("", [])) is None


def test_versions_are_compared_by_their_numbers():
    assert hosting.number("0.1.9") < hosting.number("0.1.12") < hosting.number("0.2.0")


def serve(home: Path, root: Path, port: int, monkeypatch) -> hosting.Server:
    """This version's reader, taken for an older one."""
    path = settings(home, root, port)
    monkeypatch.setenv("PYTHONPATH", str(Path(hosting.__file__).parents[1]))
    process = subprocess.Popen([sys.executable, "-m", "paperbank.cli.main", "serve", "--port", str(port)], cwd=home, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(100):
        if hosting.ask(port, "/api/ping"):
            break
        time.sleep(0.1)
    threading.Thread(target=process.wait, daemon=True).start()
    env = {"HOME": str(home), "PAPERBANK_CONFIG": str(path), "PATH": "/usr/bin:/bin"}
    argv = [sys.executable, "-m", "paperbank.cli.main", "serve", "--port", str(port)]
    return hosting.Server(hosting.Process(process.pid, 0, argv, env, str(home)), port, root, "0.1.0", 6)


@pytest.fixture
def let_children_find_the_source(monkeypatch):
    monkeypatch.setattr(hosting, "NOT_FOR_US", ())


def test_an_older_reader_gives_its_place_once_the_ingest_is_done(home, monkeypatch, capsys, let_children_find_the_source):
    root, port = library(home / "papers", 1), free_port()
    (root / "notes").mkdir(exist_ok=True)
    old = serve(home, root, port, monkeypatch)
    old.process.env["PYTHONPATH"] = str(Path(hosting.__file__).parents[1])
    held = (root / ".lock").open("a")
    lock(held)
    threading.Timer(2.5, lambda: unlock(held)).start()
    began = time.monotonic()
    assert hosting.move(old) is None
    assert time.monotonic() - began > 2
    assert "paperbank-update waiting for the ingest that runs there" in capsys.readouterr().out
    assert hosting.ask(port, "/api/ping")["version"] == __version__
    assert not hosting.alive(old.process.pid)
    end(port)


def test_the_older_reader_is_started_again_when_the_new_one_does_not_start(home, monkeypatch, let_children_find_the_source):
    root, port = library(home / "papers", 1), free_port()
    old = serve(home, root, port, monkeypatch)
    old.process.env["PYTHONPATH"] = str(Path(hosting.__file__).parents[1])
    monkeypatch.setattr(hosting, "start", lambda *_: "it did not start")
    assert hosting.move(old) == "it did not start"
    assert hosting.ask(port, "/api/ping")["root"] == str(root)
    end(port)
