"""Verbs that build and maintain the library: init, ingest, show, read, reindex, backup, doctor, serve."""

from __future__ import annotations

import importlib.util
import json
import os
import shutil
import sqlite3
from pathlib import Path

from .. import config as config_mod
from .. import index as index_mod
from .. import pages as pages_mod
from .. import pdftext, resolver
from .. import serve as serve_mod
from ..backup import backup
from ..identity import resolve_prefix
from ..ingest import Ingest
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
    with store.lock():
        results = Ingest(store, cfg).run(dry_run=args.dry_run)
    counts: dict[str, int] = {}
    for r in results:
        counts[r["action"]] = counts.get(r["action"], 0) + 1
    return {"counts": counts, "results": results}


def cmd_show(args) -> dict:
    _, store = open_store()
    paper = resolve_any(store, args.id)
    folder = store.locate(paper)
    return {"id": paper, "location": folder.parent.name if folder.parent.name == "review" else "library",
            "record": read_json(folder / "record.json"), "analysis": read_json(folder / "analysis.json"),
            "tags": read_json(folder / "tags.json", []), "reason": read_json(folder / "reason.json"),
            "pdf": str(folder / "paper.pdf")}


def cmd_read(args) -> dict:
    cfg, store = open_store()
    paper = resolve_any(store, args.id)
    folder = store.locate(paper)
    pages = pages_mod.untag((folder / "pages.txt").read_text())
    budget = args.max_bytes or store.policy()["read_max_bytes"]
    out = pages_mod.read(pages, args.pages, budget)
    if os.environ.get("PAPERBANK_RUN"):
        append_jsonl(store.root / "log" / "reads" / f"{os.environ['PAPERBANK_RUN']}.jsonl",
                     {"at": now(), "id": paper, "pages": [p["page"] for p in out["pages"]
                                                          if p.get("part", "1/1").split("/")[0] ==
                                                          p.get("part", "1/1").split("/")[1]]})
    return {"id": paper, **out}


def cmd_reindex(args) -> dict:
    _, store = open_store()
    with store.lock():
        return index_mod.refresh(store, full=args.full)


def cmd_backup(args) -> dict:
    _, store = open_store()
    return backup(store, Path(args.to).expanduser())


def cmd_serve(args) -> dict:
    cfg, store = open_store()
    port = args.port or cfg["port"]
    if args.ensure:
        return serve_mod.ensure(store, port)
    serve_mod.serve_forever(store, port)
    return {}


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
