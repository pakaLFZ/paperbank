"""Verb for papers wanted in the library: request add | list | open | watch | drop, kept in named batches.

A batch is <root>/requests/<batch>.json. A requested paper counts as received once a library paper has its DOI.
`open` sends each pending paper's publisher page (doi.org, else its OpenAlex page) to the user's browser,
through their VS Code window or, from a plain ssh terminal, through the session's `folio opener` and the reader's
`/go`, so they can download the PDF and upload it to inbox/.
`watch` tells an agent when they arrive: one JSON line as each paper is filed, which is before it is analysed, and the envelope when the batch is filled.
"""

from __future__ import annotations

import json
import re
import time
from contextlib import contextmanager

from .. import sessionopen, vscode, works
from ..openalex import Client
from ..portable import lock as lock_file
from ..refusal import Refusal
from ..store import now, read_json, write_json
from .library import open_store, ready_serve
from .literature import library_dois

ACTIONS = ("add", "list", "open", "watch", "drop")
WATCH_EVERY_S = 2.0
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


def received_line(store, batch: dict, paper: dict) -> dict:
    pages = read_json(store.paper_dir(paper["paperbank"]) / "record.json")["file"]["pages"]
    return {
        "event": "received",
        "batch": batch["batch"],
        "paper": paper["paperbank"],
        "title": paper["title"],
        "doi": paper["doi"],
        "received": batch["received"],
        "pending": batch["pending"],
        "read": f"paperbank read {paper['paperbank'][:12]} --pages 1-{pages}",
    }


def outcome(ended: str, watched: list[dict]) -> dict:
    """What `watch` answers when it ends: each batch's papers in the library, and those still missing."""
    ended_batches = []
    for batch in watched:
        papers = []
        missing = []
        for paper in batch["papers"]:
            if paper["paperbank"]:
                papers.append({"id": paper["paperbank"], "title": paper["title"]})
            else:
                missing.append({"title": paper["title"], "doi": paper["doi"], "url": paper["url"]})
        ended_batches.append({"batch": batch["batch"], "received": batch["received"], "pending": batch["pending"], "papers": papers, "missing": missing})
    return {"ended": ended, "batches": ended_batches}


def watch(store, only: str | None, settle: float | None) -> dict:
    """Prints a JSON line per received paper. One batch: the papers it already has are printed first, and it ends when every paper with a DOI is in. All batches: only what arrives from now on, with no end of its own. `settle` also ends it once papers have arrived and none more for that many seconds."""
    told = set()
    arrived_in = set()
    last_arrival = None
    first_look = True
    while True:
        if only and not batch_path(store, only).is_file():
            raise Refusal("unknown_batch", f"a request batch named {only}", "paperbank request list")
        held = library_dois(store)
        watched = []
        for name in [only] if only else batches(store):
            batch = summary(store, name, held)
            watched.append(batch)
            for paper in batch["papers"]:
                key = (name, paper["openalex"])
                if not paper["paperbank"] or key in told:
                    continue
                told.add(key)
                if only or not first_look:
                    print(json.dumps(received_line(store, batch, paper), ensure_ascii=False), flush=True)
                if not first_look:
                    arrived_in.add(name)
                    last_arrival = time.monotonic()
        if only and not any(paper["doi"] and not paper["paperbank"] for paper in watched[0]["papers"]):
            return outcome("filled", watched)
        if settle is not None and last_arrival is not None and time.monotonic() - last_arrival >= settle:
            return outcome("settled", [batch for batch in watched if batch["batch"] in arrived_in])
        first_look = False
        time.sleep(WATCH_EVERY_S)


def cmd_request(args) -> dict:
    cfg, store = open_store()
    if args.action == "watch":
        return watch(store, args.batch, args.settle)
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
        return {"added": len(added), "already_queued": len(found) - len(added), "watch": f"paperbank request watch --batch {args.batch}",
                **summary(store, args.batch, held)}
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
