"""Verbs that build and maintain the library: init, ingest, show, read, figure, reindex, backup, doctor, serve, open."""

from __future__ import annotations

import importlib.util
import json
import os
import shutil
import socket
import sqlite3
import time
import urllib.request
from pathlib import Path

from .. import config as config_mod
from .. import figure as figure_mod
from .. import index as index_mod
from .. import pages as pages_mod
from .. import pdftext, resolver
from .. import serve as serve_mod
from .. import sessionopen, vscode
from ..backup import backup
from ..identity import resolve_prefix
from ..ingest import Ingest
from ..notes import attention
from ..refusal import Refusal
from ..store import Store, append_jsonl, now, read_json


def open_store() -> tuple[dict, Store]:
    cfg = config_mod.load()
    return cfg, Store(cfg["root"]).check()


def resolve_any(store: Store, prefix: str) -> str:
    return resolve_prefix(prefix, store.library_ids() + store.review_ids())


def cmd_init(args) -> dict:
    store = Store(Path(args.root).expanduser().resolve())
    made = store.init()
    path = config_mod.write(store.root, args.mailto)
    return {"root": str(store.root), "created": made, "config": str(path), "inbox": str(store.inbox)}


def cmd_ingest(args) -> dict:
    cfg, store = open_store()
    if getattr(args, "file_jobs", None):
        cfg = {**cfg, "ingest_jobs": max(1, args.file_jobs)}
    with store.lock():
        results = Ingest(store, cfg).run(dry_run=args.dry_run)
    counts: dict[str, int] = {}
    for r in results:
        counts[r["action"]] = counts.get(r["action"], 0) + 1
    if not args.analyse or args.dry_run:
        return {"counts": counts, "results": results}
    from ..analyse import runner
    from .curate import analyse_papers

    return {"counts": counts, "results": results,
            "analysis": analyse_papers(cfg, store, runner.select(store, "pending"), args.jobs or cfg["pi"]["jobs"])}


def cmd_show(args) -> dict:
    _, store = open_store()
    paper = resolve_any(store, args.id)
    folder = store.locate(paper)
    conn = index_mod.connect(store.index_path)
    supplements = []
    for (si,) in conn.execute("SELECT id FROM papers WHERE parent = ? ORDER BY id", (paper,)).fetchall():
        supplements.append({"id": si, "pdf": str(store.paper_dir(si) / "paper.pdf")})
    conn.close()
    return {"id": paper, "location": folder.parent.name if folder.parent.name == "review" else "library",
            "record": read_json(folder / "record.json"), "analysis": read_json(folder / "analysis.json"),
            "tags": read_json(folder / "tags.json", []), "reason": read_json(folder / "reason.json"),
            "pdf": str(folder / "paper.pdf"), "supplements": supplements}


def cmd_read(args) -> dict:
    cfg, store = open_store()
    paper = resolve_any(store, args.id)
    folder = store.locate(paper)
    pages = pages_mod.untag((folder / "pages.txt").read_text(encoding="utf-8"))
    budget = args.max_bytes or store.policy()["read_max_bytes"]
    out = pages_mod.read(pages, args.pages, budget)
    if os.environ.get("PAPERBANK_RUN"):
        append_jsonl(store.root / "log" / "reads" / f"{os.environ['PAPERBANK_RUN']}.jsonl",
                     {"at": now(), "id": paper, "pages": [p["page"] for p in out["pages"]
                                                          if p.get("part", "1/1").split("/")[0] ==
                                                          p.get("part", "1/1").split("/")[1]]})
    return {"id": paper, **out}


def cmd_figure(args) -> dict:
    _, store = open_store()
    paper = resolve_any(store, args.id)
    name = f"{paper[:8]}_p{args.page}" + (f"_fig{args.figure}" if args.figure else "") + ".png"
    out = Path(args.out).expanduser() if args.out else store.root / "shots" / name
    return {"id": paper, **figure_mod.shot(store.locate(paper) / "paper.pdf", args.page, out, args.dpi, args.figure)}


def cmd_reindex(args) -> dict:
    _, store = open_store()
    with store.lock():
        return index_mod.refresh(store, full=args.full)


def cmd_backup(args) -> dict:
    _, store = open_store()
    return backup(store, Path(args.to).expanduser())


def cmd_serve(args) -> dict:
    if args.for_app:
        from .. import hosting

        return hosting.ready(json.loads(args.for_app))
    cfg, store = open_store()
    port = args.port or cfg["port"]
    if args.ensure:
        return serve_mod.ensure(store, port)
    serve_mod.serve_forever(store, port)
    return {}


LOAD_WAITS_MS = (6000, 4000)


def ask_get(port: int, path: str) -> dict | None:
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}{path}", timeout=5) as answer:
            return json.load(answer)
    except (OSError, ValueError):
        return None


def ask_server(port: int, path: str, body: dict, timeout: float = 40) -> dict | None:
    request = urllib.request.Request(f"http://127.0.0.1:{port}{path}", json.dumps(body).encode(),
                                     {"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(request, timeout=timeout) as answer:
            return json.load(answer)
    except Exception:
        return None


def ready_serve(store: Store, port: int) -> dict:
    """Start serve unless it runs, and wait until it answers with this reader."""
    served = serve_mod.ensure(store, port)
    for _ in range(40):
        if serve_mod.port_answers(port) == "paperbank":
            break
        time.sleep(0.25)
    else:
        raise Refusal("serve_not_answering", f"paperbank serve answering on port {port}",
                      f"paperbank serve --port {port}  (and read {store.root / 'log' / 'serve.log'})")
    ping = ask_get(port, "/api/ping") or {}
    if ping.get("reader") != serve_mod.READER_VERSION:
        raise Refusal("serve_too_old", f"a paperbank serve on port {port} that serves the reader",
                      f"stop the running serve (`pkill -f 'paperbank.cli.main serve'`), then rerun paperbank")
    return served


def cmd_open(args) -> dict:
    """Open the reader, or one paper in it, in the user's browser (folio's `folio open`); serve starts if it is not running.

    A plain ssh terminal asks the session's `folio opener` at once. A VS Code terminal asks VS Code to open a fresh loopback port the server opens for it, because a forward VS Code already holds for a port is often dead and accepts while relaying nothing; the browser's page load on that port is waited for, then on a second fresh port, and then the session's opener is asked."""
    cfg, store = open_store()
    paper = None
    if args.id:
        if any(p.startswith(args.id) for p in store.review_ids()) and not any(p.startswith(args.id) for p in store.library_ids()):
            raise Refusal("not_in_library", f"{args.id} in the library (it is in review/, which serve does not show)",
                          "paperbank review list")
        paper = resolve_prefix(args.id, store.library_ids())
    port = args.port or cfg["port"]
    served = ready_serve(store, port)
    note = getattr(args, "note", None)
    path = attention.app_path(paper, args.page, note)
    apps = (ask_get(port, "/api/ping") or {}).get("apps", 0)
    if apps:
        moved = ask_server(port, "/api/navigate", {"paper": paper, "page": args.page, "note": note, "author": "agent"})
        if moved and moved.get("path"):
            return {"id": paper, "serve": served["state"], "url": f"paperbank desktop app: {moved['path']}",
                    "opened": "in the desktop app", "path": moved["path"], "apps": apps}
    held = f"http://127.0.0.1:{port}{path}"
    tried = []
    for wait_ms in () if sessionopen.plain_ssh() else LOAD_WAITS_MS:
        fresh = ask_server(port, "/api/open-port", {})
        if fresh is None:
            raise Refusal("serve_too_old", f"a paperbank serve on port {port} that can open fresh ports",
                          f"stop the running serve (pid in `ps`, port {port}) and rerun paperbank open")
        url = f"http://127.0.0.1:{fresh['port']}{path}"
        window = vscode.open_in_editor(url)
        if window is None:
            break
        tried.append(fresh["port"])
        loaded = ask_server(port, "/api/open-port/wait", {"port": fresh["port"], "after": fresh["loads"], "ms": wait_ms})
        if loaded and loaded.get("loaded"):
            return {"id": paper, "serve": served["state"], "url": url, "loaded": True, "socket": window,
                    "ports_tried": tried}
    if sessionopen.over_ssh():
        before = (ask_get(port, "/api/ping") or {}).get("loads", 0)
        opened = sessionopen.open_or_refuse([held], port, [f"http://localhost:{port}{path}"],
                                            f"the link above opens the reader when your ssh session forwards port {port}")
        loaded = ask_server(port, "/api/open-port/wait", {"port": port, "after": before, "ms": LOAD_WAITS_MS[0]})
        if not (loaded and loaded.get("loaded")):
            raise Refusal("not_loaded", f"a page load: your browser was asked to open {opened[0]} and nothing reached the reader in {LOAD_WAITS_MS[0] // 1000} s, so your ssh session does not forward port {port}",
                          f"add `LocalForward {port} 127.0.0.1:{port}` to the {socket.gethostname()} block of ~/.ssh/config on your computer, then reconnect and rerun paperbank", links=[opened[0]])
        return {"id": paper, "serve": served["state"], "url": opened[0], "opened": "through your ssh session", "loaded": True}
    if not tried:
        raise Refusal("no_vscode_window", "a VS Code window connected to this machine that accepts the open",
                      f"open {held} in a browser on this machine, or connect VS Code (Remote-SSH) and rerun")
    raise Refusal("not_loaded", f"a browser load on ports {', '.join(map(str, tried))} (VS Code accepted, nothing loaded)",
                  f"ssh -L {port}:127.0.0.1:{port} {socket.gethostname()}  then open http://localhost:{port}{path}")


def cmd_update(args) -> dict:
    from .. import selfupdate

    try:
        data = selfupdate.update()
        if args.restart and data.get("updated"):
            data["restart"] = selfupdate.restart()
    except selfupdate.Refused as refused:
        raise Refusal("update_refused", refused.missing, refused.fix) from None
    return data


def cmd_doctor(args) -> dict:
    checks = []

    def check(name: str, ok: bool, detail: str = "", fix: str = "") -> None:
        checks.append({"check": name, "ok": ok, **({"detail": detail} if detail else {}), **({"fix": fix} if not ok else {})})

    try:
        cfg, store = open_store()
    except Exception as err:
        check("config_and_store", False, str(err), "paperbank init --root <data dir>")
        return {"ok": False, "checks": checks}
    check("config", True, cfg["_path"])
    check("store", True, str(store.root))
    conn = sqlite3.connect(":memory:")
    try:
        conn.execute("CREATE VIRTUAL TABLE t USING fts5(x, tokenize='trigram')")
        check("sqlite_fts5_trigram", True, sqlite3.sqlite_version)
    except sqlite3.OperationalError as err:
        check("sqlite_fts5_trigram", False, str(err), "use a Python whose SQLite is >= 3.34 with FTS5")
    for engine in (cfg["engine"], cfg.get("fallback_engine")):
        if engine:
            check(f"engine_{engine}", pdftext.available(engine), "", f"pip install 'paperbank[{engine}]'")
    check("mailto", bool(cfg.get("mailto")), cfg.get("mailto") or "", "paperbank init --root <root> --mailto <email>")
    check("proxy_env", True, os.environ.get("https_proxy") or "(none set)")
    try:
        check("doi_org_reachable", resolver.csl_for_doi("10.1038/nature14539", cfg.get("mailto")) is not None)
    except Exception as err:
        check("doi_org_reachable", False, str(err), "set https_proxy so the DOI registry is reachable")
    check("pi", shutil.which(cfg["pi"]["bin"]) is not None, cfg["pi"]["bin"], "install pi or set pi.bin in the config")
    check("citeproc_extra", importlib.util.find_spec("citeproc") is not None, "", "pip install 'paperbank[cite]'")
    inbox = [p.name for p in store.inbox.glob("*.pdf")]
    check("inbox_empty", not inbox, f"{len(inbox)} PDFs waiting", "paperbank ingest")
    if store.index_path.is_file():
        conn = index_mod.connect(store.index_path, readonly=True)
        known = dict(conn.execute("SELECT id, digest FROM files").fetchall())
        conn.close()
        stale = [p for p in store.library_ids() if known.get(p) != index_mod.folder_digest(store.paper_dir(p))]
        check("index_current", not stale, f"{len(stale)} folders newer than the index", "paperbank reindex")
    else:
        check("index_current", False, "no index.db", "paperbank reindex")
    staging = list((store.root / "library").glob(".staging-*"))
    check("no_leftover_staging", not staging, ", ".join(p.name for p in staging), "rm -r the listed .staging folders")
    return {"ok": all(c["ok"] for c in checks), "checks": checks}
