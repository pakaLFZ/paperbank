"""Verb that searches the literature outside the library: openalex search | cites | refs | find."""

from __future__ import annotations

import re
import time

from .. import index as index_mod
from .. import works
from ..openalex import Client
from ..portable import lock as lock_file
from ..refusal import Refusal
from ..store import read_json, write_json
from .library import open_store

ACTIONS = ("search", "cites", "refs", "find")


def library_dois(store) -> dict[str, str]:
    if not store.index_path.is_file():
        return {}
    conn = index_mod.connect(store.index_path, readonly=True)
    return {works.doi_key(doi): paper for paper, doi in conn.execute("select id, doi from papers where doi is not null")}


def log_run(store, argv: dict, rows: list[dict], keyed: bool) -> str:
    folder = store.root / "openalex"
    (folder / "runs").mkdir(parents=True, exist_ok=True)
    run = f"{time.strftime('%Y%m%dT%H%M%SZ', time.gmtime())}-{argv['action']}"
    write_json(folder / "runs" / f"{run}.json", {"run": run, "argv": argv, "keyed": keyed, "works": rows})
    with open(folder / ".lock", "w", encoding="utf-8") as lock:
        lock_file(lock)
        seen = read_json(folder / "works.json", {}) or {}
        write_json(folder / "works.json", works.accumulate(seen, rows, run))
    return run


def cmd_openalex(args) -> dict:
    cfg, store = open_store()
    if not args.terms:
        raise Refusal("nothing_to_search", "queries, OpenAlex ids, DOIs or titles after the action",
                      f"paperbank openalex {args.action} '<query or W-id or DOI>'")
    client = Client(cfg)
    if args.action == "search":
        rows = client.search(args.terms, args.per_query, args.year_from)
    elif args.action == "cites":
        rows = client.cites(args.terms, args.limit)
    elif args.action == "refs":
        rows = client.refs(args.terms)
    else:
        rows = client.find(args.terms)
    rows = works.mark_library(works.merge(rows), library_dois(store))
    if args.grep:
        pattern = re.compile(args.grep, re.I)
        rows = [r for r in rows if pattern.search(r["title"] + " " + r["abstract"])]
    argv = {"action": args.action, "terms": args.terms, "grep": args.grep}
    run = None if args.no_log else log_run(store, argv, rows, client.keyed)
    return {"count": len(rows), "in_library": sum(bool(r["paperbank"]) for r in rows), "keyed": client.keyed,
            "run": run, "works": rows}
