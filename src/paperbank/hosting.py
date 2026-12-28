"""What the desktop app asks of an ssh host it opens: `paperbank serve --for-app '{"version", "reader", "root", "port"}'`, run by a copy on the host at least as new as the app (src-tauri/src/host_setup.sh puts it there). It finds the library, has it served by a copy as new as the app, and answers {"port", "root", "others": [{"root", "papers"}], "old"}; lines that start with "paperbank-step " (setting up) or "paperbank-update " (updating) tell the window what is going on.

Which library: the one on `port` (served by a start command the user wrote for the device), the one saved for the device, those the user's running servers serve (the most papers first), the one $PAPERBANK_CONFIG of the login shell names, the one of ~/.config/paperbank/config.json, those standing in the home folder at most two levels deep; the first of these that holds papers, else the first there is, else a new one. A library that settings name and that is not there (a disk not mounted) is never replaced by a new, empty one.

A server older than the app is moved over: an ingest or import under way is waited for, notes.db is copied, the server is stopped as `paperbank update --restart` stops it, and this copy serves the same library on the same port with the same settings. If that fails the old server is started again as it was, and "old" says why. A newer server is left as it is, and so is every process that is not this user's with this home folder.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import signal
import socket
import sqlite3
import subprocess
import sys
import time
import urllib.request
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path

from . import __version__, config, pdftext
from .portable import detached, lock, unlock
from .processes import Process, alive, mine
from .refusal import Refusal
from .store import Store

SETTINGS = ".config/paperbank/config.json"
OURS = ".local/share/paperbank"
NOT_FOR_US = ("PYTHONPATH", "PYTHONHOME", "VIRTUAL_ENV", "__PYVENV_LAUNCHER__")
GENERATED = "from paperbank.cli.main import main"
STOPS_IN_S = 20
STARTS_IN_S = 60
LOOKS_FOR_OTHERS_S = 3


@dataclass
class Server:
    process: Process
    port: int
    root: Path
    version: str
    reader: int


@dataclass
class Library:
    root: Path
    papers: int
    settings: Path | None = None
    server: Server | None = None


def step(words: str, kind: str = "update") -> None:
    try:
        print(f"paperbank-{kind} {words}", flush=True)
    except OSError:
        pass  # the app has gone; a move that has begun is finished all the same


def number(version: str) -> tuple[int, ...]:
    return tuple(int(part) for part in re.findall(r"\d+", version)[:3])


def settings_of(env: dict, cwd: str | None) -> Path:
    """The settings file a paperbank started with this environment in this folder reads (config.candidates)."""
    if env.get("PAPERBANK_CONFIG"):
        return Path(cwd or "/") / Path(env["PAPERBANK_CONFIG"]).expanduser()
    if cwd and (Path(cwd) / "paperbank.json").is_file():
        return Path(cwd) / "paperbank.json"
    return Path.home() / SETTINGS


def read(path: Path) -> dict:
    try:
        found = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return found if isinstance(found, dict) else {}


def ask(port: int, path: str) -> dict:
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}{path}", timeout=5) as answer:
            return json.load(answer)
    except (OSError, ValueError):
        return {}


def port_in(argv: list[str]) -> int | None:
    found = re.search(r"--port[ =](\d+)", " ".join(argv))
    return int(found[1]) if found else None


def is_server(argv: list[str]) -> bool:
    if "serve" not in argv or "--ensure" in argv or "--for-app" in argv:
        return False
    before = argv[:argv.index("serve")]
    return any(each == "paperbank.cli.main" or os.path.basename(each) == "paperbank" for each in before)


def running() -> list[Server]:
    found = [each for each in mine(is_server) if each.env.get("HOME") == str(Path.home())]
    parents = {each.parent for each in found}
    servers = []
    for process in found:
        if process.pid in parents:
            continue  # a wrapper such as `uv run`: its child is the server
        settings = read(settings_of(process.env, process.cwd))
        port = port_in(process.argv) or settings.get("port") or config.DEFAULTS["port"]
        answer = ask(port, "/api/ping")
        root = answer.get("root") or settings.get("root")
        if answer.get("service") == "paperbank" and root:
            servers.append(Server(process, port, Path(root).resolve(), answer.get("version", "0"), answer.get("reader", 0)))
    return servers


def is_library(root: Path) -> bool:
    return (root / "library").is_dir() and (root / "policy" / "policy.json").is_file()


def papers(root: Path) -> int:
    count = 0
    for shard in os.scandir(root / "library"):
        if len(shard.name) == 2 and shard.is_dir():
            count += sum(1 for _ in os.scandir(shard))
    return count


def standing_in(folder: Path, until: float, levels: int = 2) -> list[Path]:
    """The libraries inside a folder, looked for until that moment."""
    try:
        inside = sorted(Path(each) for each in os.scandir(folder) if not each.name.startswith(".") and each.is_dir())
    except OSError:
        return []
    found = []
    for each in inside:
        if time.monotonic() > until:
            break
        if is_library(each):
            found.append(each)
        elif levels > 1:
            found.extend(standing_in(each, until, levels - 1))
    return found


def libraries(saved: str, servers: list[Server], port: int | None = None) -> list[Library]:
    """Every library of the user on this host, in the order they are taken; one that settings name and that is not there has -1 papers."""
    found: dict[Path, Library] = {}

    def add(root: Path, settings: Path | None = None, server: Server | None = None) -> None:
        root = root.expanduser().resolve()
        each = found.setdefault(root, Library(root, papers(root) if is_library(root) else -1))
        each.settings = each.settings or settings
        each.server = each.server or server

    for server in servers:
        if server.port == port:
            add(server.root, settings_of(server.process.env, server.process.cwd), server)
    if saved:
        add(Path(saved))
    for server in sorted(servers, key=lambda each: papers(each.root) if is_library(each.root) else -1, reverse=True):
        add(server.root, settings_of(server.process.env, server.process.cwd), server)
    for path in (settings_of(dict(os.environ), None), Path.home() / SETTINGS):
        if read(path).get("root"):
            add(Path(read(path)["root"]), path)
    known = any(each.papers > 0 for each in found.values())
    for root in standing_in(Path.home(), time.monotonic() + (LOOKS_FOR_OTHERS_S if known else 600)):
        add(root)
    return list(found.values())


def choose(found: list[Library]) -> Library | None:
    for each in found:
        if each.papers > 0:
            return each
    for each in found:
        if each.papers < 0:
            raise Refusal("library_missing", f"the library folder {each.root}, which {each.settings or 'this device'} names and which is not there now",
                          f"mount the disk it is on, or name the library's folder in {each.settings or Path.home() / SETTINGS}, then reconnect")
    return found[0] if found else None


def taken(port: int) -> bool:
    with socket.socket() as probe:
        probe.settimeout(1)
        return probe.connect_ex(("127.0.0.1", port)) == 0


def free_port(wanted: int) -> int:
    if not taken(wanted):
        return wanted
    with socket.socket() as free:
        free.bind(("127.0.0.1", 0))
        return free.getsockname()[1]


def settings_for(root: Path) -> Path:
    """A settings file for a library that none names: the usual one when it names no library yet, else one beside it."""
    usual = Path.home() / SETTINGS
    known = read(usual)
    path = usual.with_name(f"{root.name}-{hashlib.sha256(str(root).encode()).hexdigest()[:8]}.json") if known.get("root") else usual
    settings = {
        "engine": "pymupdf",
        "fallback_engine": None,
        **known,
        "root": str(root),
        "port": free_port(known.get("port") or config.DEFAULTS["port"]),
    }
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(settings, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    return path


def python_of(program: str | None) -> str | None:
    """The Python of a launcher that pip or uv made; None for a script someone wrote."""
    try:
        text = Path(program or "").read_text(encoding="utf-8")
    except (OSError, ValueError):
        return None
    first = text.split("\n", 1)[0]
    if GENERATED not in text or not first.startswith("#!"):
        return None
    python = Path(first[2:].strip())
    return str(python) if python.is_file() else None


def out_of(command: list[str]) -> str:
    try:
        done = subprocess.run(command, stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=120)
    except (OSError, subprocess.SubprocessError):
        return ""
    return done.stdout.strip() if done.returncode == 0 else ""


def has(python: str, module: str) -> bool:
    return out_of([python, "-c", f"import importlib.util as u; print(u.find_spec({module!r}) is not None)"]) == "True"


def take_over_extras(python: str) -> bool:
    """What an older copy could do and this one cannot: docling is run by that copy's own Python, manubot is installed here. False when something stays behind."""
    if not pdftext.available("docling"):
        lent = Path(python).parent.parent / pdftext.LENT.name
        if has(python, "docling"):
            pdftext.LENT.write_text(python, encoding="utf-8")
        elif lent.is_file() and lent != pdftext.LENT:
            shutil.copy2(lent, pdftext.LENT)
    if not has(python, "manubot") or has(sys.executable, "manubot"):
        return True
    uv = Path.home() / OURS / "uv" / "uv"
    if uv.is_file():
        out_of([str(uv), "pip", "install", "--quiet", "--python", sys.executable, "manubot>=0.6"])
    return has(sys.executable, "manubot")


def put_command() -> None:
    """`paperbank` in ~/.local/bin runs this copy: made when the host has no such command; a generated launcher of an older one is kept as paperbank-<its version>; a script someone wrote stays."""
    ours = Path.home() / OURS
    program = ours / "current" / "bin" / "paperbank"
    if not program.exists():
        return
    link = Path.home() / ".local" / "bin" / "paperbank"
    if link.is_symlink() and link.resolve().is_relative_to(ours.resolve()):
        if link.readlink() == program:
            return
        link.unlink()
    elif os.path.lexists(link):
        python = python_of(str(link))
        version = python and out_of([python, "-c", "import paperbank; print(paperbank.__version__)"])
        if not version or number(version) >= number(__version__) or not take_over_extras(python):
            return
        kept = link.with_name(f"paperbank-{version}")
        while os.path.lexists(kept):
            kept = kept.with_name(f"{kept.name}-before")
        link.rename(kept)
    elif shutil.which("paperbank") and not Path(shutil.which("paperbank")).resolve().is_relative_to(ours.resolve()):
        return
    link.parent.mkdir(parents=True, exist_ok=True)
    link.symlink_to(program)


def busy(server: Server) -> str | None:
    """What the older server or an agent is in the middle of, in words; None when it can be stopped."""
    inbox = ask(server.port, "/api/inbox")
    if inbox.get("running"):
        left = sum(each.get("status") in ("waiting", "filing") for each in inbox.get("files", []))
        return "waiting until " + ("1 paper being added there is filed" if left == 1 else f"{left} papers being added there are filed")
    zotero = ask(server.port, "/api/zotero")
    if any((zotero.get(job) or {}).get("running") for job in ("import", "export")):
        return "waiting for the Zotero import or export that runs there"
    return None


@contextmanager
def at_rest(server: Server):
    """The library's write lock, held once nothing is being filed: no ingest is cut off, and none begins while the server moves."""
    told = None
    with (server.root / ".lock").open("a", encoding="utf-8") as held:
        while True:
            try:
                lock(held, blocking=False)
            except BlockingIOError:
                words = busy(server) or "waiting for the ingest that runs there"
            else:
                words = busy(server)
                if not words:
                    break
                unlock(held)
            if words != told:
                step(words)
                told = words
            time.sleep(1)
        try:
            yield
        finally:
            unlock(held)


def keep_copy(root: Path) -> None:
    """notes.db as it was before this version opened it for the first time: <root>/notes/before-<version>.db."""
    notes, copy = root / "notes" / "notes.db", root / "notes" / f"before-{__version__}.db"
    if not notes.is_file() or copy.exists():
        return
    partial = copy.with_suffix(".partial")
    source, target = sqlite3.connect(notes, timeout=30), sqlite3.connect(partial)
    try:
        source.backup(target)
    finally:
        source.close()
        target.close()
    partial.replace(copy)


def launch(argv: list[str], env: dict, cwd: str | None, root: Path, port: int, version: str | None) -> str | None:
    """Start a server and wait until it answers for this library; None, or why it did not."""
    log = root / "log" / "serve.log"
    log.parent.mkdir(exist_ok=True)
    with log.open("ab") as out:
        begin = out.tell()
        try:
            process = subprocess.Popen(argv, env=env, cwd=cwd if cwd and Path(cwd).is_dir() else None, stdin=subprocess.DEVNULL, stdout=out, stderr=out, **detached())
        except OSError as error:
            return str(error)
    deadline = time.monotonic() + STARTS_IN_S
    while process.poll() is None and time.monotonic() < deadline:
        answer = ask(port, "/api/ping")
        if answer.get("service") == "paperbank" and Path(answer.get("root", root)).resolve() == root and version in (None, answer.get("version")):
            return None
        time.sleep(0.2)
    if process.poll() is None:
        process.terminate()
        return f"it did not answer on port {port} in {STARTS_IN_S} s"
    said = log.read_bytes()[begin:].decode("utf-8", "replace").strip().splitlines()
    return said[-1] if said else f"it ended with status {process.returncode}"


def start(root: Path, port: int, env: dict, cwd: str | None) -> str | None:
    clean = {}
    for name, value in env.items():
        if name not in NOT_FOR_US:
            clean[name] = value
    return launch([sys.executable, "-m", "paperbank.cli.main", "serve", "--port", str(port)], clean, cwd, root, port, __version__)


def stop(server: Server) -> bool:
    os.kill(server.process.pid, signal.SIGTERM)
    deadline = time.monotonic() + STOPS_IN_S
    while alive(server.process.pid) or taken(server.port):
        if time.monotonic() > deadline:
            return False
        time.sleep(0.1)
    return True


def move(server: Server) -> str | None:
    """Serve what `server` serves with this copy, on its port; None, or why the old one is still, or again, the one that serves."""
    was = server.process
    take_over_extras(shutil.which(was.argv[0], path=was.env.get("PATH")) or str(Path(was.cwd or "/") / was.argv[0]))
    with at_rest(server):
        step("moving the reader to the new version")
        try:
            keep_copy(server.root)
        except (OSError, sqlite3.Error) as error:
            return f"its notes could not be copied first: {error}"
        if not stop(server):
            return f"the old reader (pid {was.pid}) did not stop, or something starts it again"
        why = start(server.root, server.port, was.env, was.cwd)
        if why is None:
            return None
        step("starting the old version again")
        again = launch(was.argv, was.env, was.cwd, server.root, server.port, None)
    if again:
        raise Refusal("serve_not_answering", f"a reader for {server.root}: the new version did not start ({why}), and neither did the old one ({again})",
                      f"read {server.root / 'log' / 'serve.log'} on the host, then reconnect")
    return why


def serve(library: Library, version: str, reader: int) -> tuple[int, str | None]:
    """The port this library is served on, and why by an older copy, if it is."""
    server = library.server
    if server:
        if number(server.version) >= number(version) and server.reader >= reader:
            return server.port, None
        return server.port, move(server)
    settings = library.settings or settings_for(library.root)
    keep_copy(library.root)
    port = free_port(read(settings).get("port") or config.DEFAULTS["port"])
    env = {**os.environ, "PAPERBANK_CONFIG": str(settings)}
    why = start(library.root, port, env, str(Path.home()))
    if why:
        raise Refusal("serve_not_answering", f"a reader for {library.root}: {why}", f"read {library.root / 'log' / 'serve.log'} on the host, then reconnect")
    return port, None


@contextmanager
def one_at_a_time():
    """Two windows, or two computers, that open the same host take turns."""
    folder = Path.home() / OURS
    folder.mkdir(parents=True, exist_ok=True)
    with (folder / "app.lock").open("a") as held:
        lock(held)
        yield


def ready(asked: dict) -> dict:
    signal.signal(signal.SIGHUP, signal.SIG_IGN)
    with one_at_a_time():
        put_command()
        found = libraries(asked.get("root") or "", running(), asked.get("port"))
        library = choose(found)
        if library is None:
            step("making the library", "step")
            root = Path.home() / "Documents" / "paperbank"
            Store(root).init()
            library = Library(root.resolve(), 0)
        port, old = serve(library, asked["version"], asked["reader"])
    others = []
    for each in found:
        if each.papers > 0 and each is not library:
            others.append({"root": str(each.root), "papers": each.papers})
    return {"port": port, "root": str(library.root), "others": others, "old": old}
