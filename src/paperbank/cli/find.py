"""Read verbs: search, filter, cite, refs, tags."""

from __future__ import annotations

from .. import citeformat, citestyles
from .. import index as index_mod
from .. import search as search_mod
from ..identity import resolve_prefix
from ..refusal import Refusal
from ..store import read_json, write_json
from ..tags import normalise, promotable
from .envelope import read_query
from .library import open_store


def connect(store):
    if not store.index_path.is_file():
        raise Refusal("no_index", "index.db", "paperbank reindex")
    return index_mod.connect(store.index_path, readonly=True)


def library_id(store, prefix: str) -> str:
    return resolve_prefix(prefix, store.library_ids())


def cmd_search(args) -> dict:
    _, store = open_store()
    where = read_query(args.where) if args.where else {}
    conn = connect(store)
    if args.in_ == "pages":
        hits = search_mod.search_pages(conn, args.text, where, args.limit, args.exact)
    elif args.in_ == "meta":
        hits = search_mod.search_meta(conn, args.text, where, args.limit)
    else:
        hits = search_mod.search_claims(conn, args.text, where, args.limit)
    return {"count": len(hits), "hits": hits}


def cmd_filter(args) -> dict:
    _, store = open_store()
    papers = search_mod.filter_papers(connect(store), read_query(args.query), args.limit)
    return {"count": len(papers), "papers": papers}


def cmd_cite(args) -> dict:
    _, store = open_store()
    if args.query:
        ids = [p["id"] for p in search_mod.filter_papers(connect(store), read_query(args.query), 10000)]
    elif args.ids:
        ids = [library_id(store, i) for i in args.ids]
    else:
        raise Refusal("nothing_to_cite", "paper ids or --query", "paperbank cite <id> --as bibtex")
    items = [read_json(store.paper_dir(p) / "record.json")["csl"] for p in ids]
    if args.as_ == "csl-json":
        return {"format": "csl-json", "items": [{k: v for k, v in i.items()} for i in items]}
    if args.as_ == "bibtex":
        return {"format": "bibtex", "text": "\n".join(citeformat.to_bibtex(i) for i in items)}
    if args.as_ == "ris":
        return {"format": "ris", "text": "\n".join(citeformat.to_ris(i) for i in items)}
    return {"format": "text", "style": args.style, "entries": citeformat.to_text(items, citestyles.path(args.style))}


def cmd_refs(args) -> dict:
    _, store = open_store()
    paper = library_id(store, args.id)
    return {"id": paper, **search_mod.references(connect(store), paper)}


def cmd_tags(args) -> dict:
    _, store = open_store()
    policy = store.policy()
    if args.action == "list":
        return {"vocabulary": policy["tag_vocabulary"], "counts": search_mod.tag_counts(connect(store))}
    if args.action in ("add", "remove"):
        if not args.id or not args.tag:
            raise Refusal("missing_args", "a paper id and a tag", f"paperbank tags {args.action} <id> <tag>")
        paper = library_id(store, args.id)
        tag = normalise(args.tag)
        folder = store.paper_dir(paper)
        with store.lock():
            tags = read_json(folder / "tags.json", []) or []
            tags = sorted(set(tags) | {tag}) if args.action == "add" else [t for t in tags if t != tag]
            write_json(folder / "tags.json", tags)
            store.event(folder, f"tag-{args.action}", tag=tag)
            index_mod.refresh(store)
        return {"id": paper, "tags": tags}
    counts = {r["tag"]: r["papers"] for r in search_mod.tag_counts(connect(store)) if r["source"] == "proposed_new"}
    ready = promotable(counts, policy["tag_vocabulary"], policy["tag_promote_min_uses"])
    if args.apply and ready:
        with store.lock():
            policy["tag_vocabulary"] = policy["tag_vocabulary"] + ready
            write_json(store.policy_path, policy)
    return {"promotable": ready, "applied": bool(args.apply and ready), "min_uses": policy["tag_promote_min_uses"]}
