"""Ideas on disk under <root>/ideas/: items/<slug>.json, gaps/<G>.json, relations.jsonl."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

from ..identity import resolve_prefix
from ..refusal import Refusal
from ..store import Store, now, read_json, write_json
from . import record as rec


class Ideas:
    def __init__(self, store: Store) -> None:
        self.store = store
        self.root = store.root / "ideas"
        for sub in ("items", "gaps"):
            (self.root / sub).mkdir(parents=True, exist_ok=True)

    def resolve_paper(self, prefix: str) -> str:
        return resolve_prefix(prefix, self.store.library_ids())

    def item_path(self, slug: str) -> Path:
        return self.root / "items" / f"{slug}.json"

    def gap_ids(self) -> set[str]:
        return {p.stem for p in (self.root / "gaps").glob("G*.json")}

    def gaps(self) -> list[dict]:
        return sorted((read_json(p) for p in (self.root / "gaps").glob("G*.json")), key=lambda g: int(g["id"][1:]))

    def items(self) -> list[dict]:
        return [read_json(p) for p in sorted((self.root / "items").glob("*.json"))]

    def slugs(self) -> list[str]:
        return sorted(p.stem for p in (self.root / "items").glob("*.json"))

    def get(self, slug: str) -> dict:
        path = self.item_path(slug)
        if not path.is_file():
            matches = [s for s in self.slugs() if s.lower().startswith(slug.lower())]
            if len(matches) != 1:
                raise Refusal("unknown_idea", "an idea slug or unique prefix", "paperbank ideas list --json id,title",
                              given=slug, candidates=matches[:10])
            path = self.item_path(matches[0])
        return read_json(path)

    def add(self, data: dict) -> dict:
        record = rec.new_idea(data, self.gap_ids(), self.resolve_paper, now())
        if self.item_path(record["id"]).exists():
            raise Refusal("idea_exists", f"a new slug ({record['id']} is taken)",
                          f"paperbank ideas update {record['id']} --query '{{...}}'")
        write_json(self.item_path(record["id"]), record)
        return record

    def update(self, slug: str, changes: dict, event: str = "updated") -> dict:
        record = rec.apply(self.get(slug), changes, self.gap_ids(), self.resolve_paper, now(), event=event)
        write_json(self.item_path(record["id"]), record)
        return record

    def put_gap(self, data: dict) -> dict:
        gap = rec.new_gap(data, now())
        write_json(self.root / "gaps" / f"{gap['id']}.json", gap)
        return gap

    def relate(self, data: dict) -> dict:
        relation = rec.relation(data, self.resolve_paper)
        key = hashlib.sha256(json.dumps(relation, sort_keys=True).encode()).hexdigest()[:16]
        existing = {r["key"] for r in self.relations()}
        if key not in existing:
            with (self.root / "relations.jsonl").open("a", encoding="utf-8") as fh:
                fh.write(json.dumps({"key": key, **relation}, sort_keys=True) + "\n")
        return {"key": key, **relation, "new": key not in existing}

    def relations(self) -> list[dict]:
        path = self.root / "relations.jsonl"
        return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()] if path.is_file() else []
