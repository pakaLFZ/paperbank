"""Small-file backup: one JSON per paper (record, analysis, manual tags) sharded by id, plus a manifest.

Ideas (items, gaps, relations) are copied as they are; the reader's notes.db as a consistent SQLite snapshot, with the
pictures of marked areas. No PDFs, page text, registry reference lists or index. Output is deterministic (sorted keys),
so a re-run with nothing changed leaves the files byte-identical.
"""

from __future__ import annotations

import hashlib
import json
import sqlite3
from pathlib import Path

from . import policy as policy_mod
from .store import Store, read_json

DROP_FROM_RECORD = ("by_name",)


def entry(folder: Path) -> dict:
    record = read_json(folder / "record.json")
    return {"record": {k: v for k, v in record.items() if k not in DROP_FROM_RECORD},
            "analysis": read_json(folder / "analysis.json"),
            "tags": read_json(folder / "tags.json", [])}


def text(data: object) -> str:
    return json.dumps(data, indent=1, sort_keys=True, ensure_ascii=False) + "\n"


def backup(store: Store, target: Path) -> dict:
    written = unchanged = 0
    papers = store.library_ids()
    manifest = {"papers": {}, "policy_digest": policy_mod.digest(store.policy())}
    for paper in papers:
        body = text(entry(store.paper_dir(paper)))
        path = target / "meta" / paper[:2] / f"{paper}.json"
        manifest["papers"][paper] = hashlib.sha256(body.encode()).hexdigest()
        if path.is_file() and path.read_text(encoding="utf-8") == body:
            unchanged += 1
            continue
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(body, encoding="utf-8")
        written += 1
    removed = 0
    for path in (target / "meta").glob("??/*.json"):
        if path.stem not in manifest["papers"]:
            path.unlink()
            removed += 1
    ideas = store.root / "ideas"
    copied = 0
    for path in sorted(ideas.rglob("*")) if ideas.is_dir() else []:
        if path.is_file() and path.suffix in (".json", ".jsonl"):
            out = target / "ideas" / path.relative_to(ideas)
            if not out.is_file() or out.read_bytes() != path.read_bytes():
                out.parent.mkdir(parents=True, exist_ok=True)
                out.write_bytes(path.read_bytes())
                copied += 1
    notes = store.root / "notes"
    if (notes / "notes.db").is_file():
        (target / "notes" / "shots").mkdir(parents=True, exist_ok=True)
        source = sqlite3.connect(f"file:{notes / 'notes.db'}?mode=ro", uri=True)
        snapshot = sqlite3.connect(target / "notes" / "notes.db")
        source.backup(snapshot)
        snapshot.close()
        source.close()
        for path in sorted((notes / "shots").glob("*.png")):
            out = target / "notes" / "shots" / path.name
            if not out.is_file():
                out.write_bytes(path.read_bytes())
                copied += 1
    (target / "policy.json").write_text(text(store.policy()), encoding="utf-8")
    (target / "MANIFEST.json").write_text(text(manifest), encoding="utf-8")
    return {"target": str(target), "papers": len(papers), "written": written, "unchanged": unchanged,
            "removed": removed, "ideas_files_written": copied}
