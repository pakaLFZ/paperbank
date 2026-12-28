"""`paperbank ideas ...`: record, link, filter and check research ideas against the library."""

from __future__ import annotations

from pathlib import Path

from .. import index as index_mod
from ..ideas import novelty
from ..ideas.files import Ideas
from ..ideas.wikiimport import read_wiki
from ..refusal import Refusal
from ..store import now
from .envelope import read_query
from .library import open_store

LIST_KEYS = ("stage", "outcome", "gap", "tag", "paper", "doi", "text", "novelty", "validation")


def matches(idea: dict, query: dict) -> bool:
    unknown = sorted(set(query) - set(LIST_KEYS))
    if unknown:
        raise Refusal("bad_query", f"only these keys: {', '.join(LIST_KEYS)}", "paperbank schema idea", given=unknown)
    refs = idea.get("based_on", [])
    checks = {
        "stage": lambda v: idea["stage"] == v,
        "outcome": lambda v: idea["outcome"] == v,
        "gap": lambda v: v in idea["gaps"],
        "tag": lambda v: v in idea["tags"],
        "paper": lambda v: any(r.get("paper", "").startswith(v) for r in refs),
        "doi": lambda v: any(r.get("doi") == v.lower() for r in refs),
        "novelty": lambda v: idea.get("novelty", {}).get("status") == v,
        "validation": lambda v: (idea.get("validation") or {}).get("status", "none") == v,
        "text": lambda v: all(w.lower() in " ".join(str(idea.get(k, "")) for k in ("title", "thesis", "description")).lower()
                              for w in str(v).split()),
    }
    return all(checks[k](v) for k, v in query.items())


def summary(idea: dict) -> dict:
    return {k: idea.get(k) for k in ("id", "title", "stage", "outcome", "gaps", "tags")} | {
        "novelty": idea.get("novelty", {}).get("status"), "papers": len(idea.get("based_on", [])),
        "validation": (idea.get("validation") or {}).get("status"),
        "validation_folder": (idea.get("validation") or {}).get("folder")}


def cmd_ideas(args) -> dict:
    _, store = open_store()
    ideas = Ideas(store)
    action, target = args.action, args.target
    query = read_query(args.query) if args.query else None
    if action == "add":
        if query is None:
            raise Refusal("missing_args", "--query with the idea JSON", "paperbank schema idea")
        with store.lock():
            return ideas.add(query)
    if action == "update":
        if not target or query is None:
            raise Refusal("missing_args", "an idea slug and --query with the changed fields",
                          "paperbank ideas update <slug> --query '{\"outcome\": \"negative\"}'")
        with store.lock():
            return ideas.update(target, query, event=args.event or "updated")
    if action == "show":
        if not target:
            raise Refusal("missing_args", "an idea slug", "paperbank ideas list --json id,title")
        return ideas.get(target)
    if action == "list":
        found = [summary(i) for i in ideas.items() if matches(i, query or {})]
        return {"count": len(found), "ideas": found}
    if action == "gap":
        if target == "list" or target is None:
            return {"gaps": ideas.gaps()}
        if target in ("add", "update") and query is not None:
            with store.lock():
                return ideas.put_gap(query)
        raise Refusal("missing_args", "gap list, or gap add/update with --query",
                      "paperbank ideas gap add --query '{\"id\": \"G1\", \"text\": \"...\"}'")
    if action == "relate":
        if query is None:
            raise Refusal("missing_args", "--query with the relation", "paperbank schema relation")
        with store.lock():
            return ideas.relate(query)
    if action == "relations":
        return {"relations": ideas.relations()}
    if action == "novelty":
        if not target:
            raise Refusal("missing_args", "an idea slug", "paperbank ideas novelty <slug>")
        if not store.index_path.is_file():
            raise Refusal("no_index", "index.db", "paperbank reindex")
        idea = ideas.get(target)
        conn = index_mod.connect(store.index_path, readonly=True)
        found = novelty.overlaps(conn, idea, args.limit)
        conn.close()
        with store.lock():
            ideas.update(idea["id"], {"novelty": {**idea.get("novelty", {"status": "unchecked"}),
                                                  "retrieved_at": now(), "retrieved": found["hits"]}},
                         event="novelty-retrieved")
        return {"id": idea["id"], **found, "record_with": f"paperbank ideas update {idea['id']} --query "
                "'{\"novelty\": {\"status\": \"open|partial|done\", \"note\": \"...\"}}'"}
    if action == "import-wiki":
        if not target:
            raise Refusal("missing_args", "the path of a research-wiki folder", "paperbank ideas import-wiki <path>")
        gaps, items = read_wiki(Path(target).expanduser())
        done = {"gaps": 0, "ideas": 0, "skipped": []}
        with store.lock():
            for gap in gaps:
                ideas.put_gap(gap)
                done["gaps"] += 1
            for item in items:
                if ideas.item_path(item["id"]).exists():
                    done["skipped"].append(item["id"])
                    continue
                ideas.add(item)
                done["ideas"] += 1
        return done
    raise Refusal("unknown_action", "one of add, update, show, list, gap, relate, relations, novelty, import-wiki",
                  "paperbank ideas list")
