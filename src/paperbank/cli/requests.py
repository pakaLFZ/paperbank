"""Verb for papers wanted in the library: request add | list | open | drop, kept in named batches.

A batch is <root>/requests/<batch>.json. A requested paper counts as received once a library paper has its DOI.
`open` sends each pending paper's publisher page (doi.org, else its OpenAlex page) to the user's browser,
through their VS Code window or, from a plain ssh terminal, through the session's `folio opener` and the reader's
`/go`, so they can download the PDF and upload it to inbox/.
"""

from __future__ import annotations

import re
from contextlib import contextmanager

from .. import sessionopen, vscode, works
from ..openalex import Client
from ..portable import lock as lock_file
from ..refusal import Refusal
from ..store import now, read_json, write_json
from .library import open_store, ready_serve
from .literature import library_dois

ACTIONS = ("add", "list", "open", "drop")
BATCH = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$")


def batch_path(store, batch: str):
    if not batch or not BATCH.match(batch):
        raise Refusal("bad_batch", "a batch name of letters, digits, '.', '_' or '-' (at most 64)",
                      "paperbank request <action> --batch <name>", given=batch)
    return store.root / "requests" / f"{batch}.json"


@contextmanager
def requests_lock(store):
    folder = store.root / "requests"
    folder.mkdir(exist_ok=True)
    with open(folder / ".lock", "w", encoding="utf-8") as lock:
        lock_file(lock)
        yield


def batches(store) -> list[str]:
    folder = store.root / "requests"
    return sorted(p.stem for p in folder.glob("*.json")) if folder.is_dir() else []


def landing(paper: dict) -> str:
    return f"https://doi.org/{paper['doi']}" if paper.get("doi") else f"https://openalex.org/{paper['openalex']}"


def with_status(papers: list[dict], held: dict[str, str]) -> list[dict]:
    return [{**p, "paperbank": held.get(works.doi_key(p.get("doi"))), "url": landing(p)} for p in papers]


def summary(store, batch: str, held: dict[str, str]) -> dict:
    data = read_json(batch_path(store, batch))
    papers = with_status(data["papers"], held)
    return {"batch": batch, "note": data.get("note"), "created": data["created"],
            "pending": sum(not p["paperbank"] for p in papers), "received": sum(bool(p["paperbank"]) for p in papers),
            "papers": papers}


def cmd_request(args) -> dict:
    cfg, store = open_store()
    held = library_dois(store)
    if args.action == "list":
        names = [args.batch] if args.batch else batches(store)
        if args.batch and not batch_path(store, args.batch).is_file():
            raise Refusal("unknown_batch", f"a request batch named {args.batch}", "paperbank request list")
        return {"batches": [summary(store, name, held) for name in names]}
    path = batch_path(store, args.batch)
    if args.action == "add":
        if not args.works:
            raise Refusal("nothing_to_request", "OpenAlex ids, DOIs or titles to request",
                          f"paperbank request add <W-id|DOI>... --batch {args.batch}")
        found = Client(cfg).find(args.works)
        with requests_lock(store):
            data = read_json(path) or {"batch": args.batch, "created": now(), "note": args.note, "papers": []}
            if args.note:
                data["note"] = args.note
            known = {p["openalex"] for p in data["papers"]}
            added = [{"openalex": w["id"], "doi": w["doi"], "title": w["title"], "year": w["year"],
                      "reason": args.reason, "added": now()} for w in found if w["id"] not in known]
            data["papers"] += added
            write_json(path, data)
        return {"added": len(added), "already_queued": len(found) - len(added), **summary(store, args.batch, held)}
    if not path.is_file():
        raise Refusal("unknown_batch", f"a request batch named {args.batch}", "paperbank request list")
    if args.action == "drop":
        with requests_lock(store):
            data = read_json(path)
            keep = [p for p in data["papers"]
                    if not ({p["openalex"], works.doi_key(p.get("doi"))} & {works.doi_key(w) or w for w in args.works})]
            dropped = len(data["papers"]) - len(keep)
            if args.works:
                write_json(path, {**data, "papers": keep})
            else:
                path.unlink()
        return {"batch": args.batch, "dropped": dropped if args.works else len(data["papers"]),
                "batch_removed": not args.works}
    urls = [p["url"] for p in summary(store, args.batch, held)["papers"] if not p["paperbank"]][:args.limit]
    if not urls:
        return {"batch": args.batch, "opened": 0, "urls": [], "note": "every paper in this batch is received"}
    done = {"batch": args.batch, "opened": len(urls), "urls": urls, "upload_to": str(store.inbox), "then": "paperbank ingest --analyse"}
    window = None if sessionopen.plain_ssh() else vscode.open_all(urls)
    if window is not None:
        return {**done, "all_confirmed": window["answered"]}
    if not sessionopen.over_ssh():
        raise Refusal("no_vscode_window", "a VS Code window connected to this machine that accepts the open",
                      "connect VS Code (Remote-SSH) to this machine and rerun", urls=urls)
    ready_serve(store, cfg["port"])
    sessionopen.open_or_refuse([sessionopen.through_reader(cfg["port"], url) for url in urls], cfg["port"],
                               urls, "the links above open in any browser", urls=urls)
    return {**done, "through": "your ssh session"}
