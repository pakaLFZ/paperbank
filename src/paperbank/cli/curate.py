"""Verbs that change judgements: analyse, review, link-si, schema."""

from __future__ import annotations

import json
import os
import shutil

from .. import csl as csl_mod
from .. import index as index_mod
from ..analyse import runner
from ..doi import normalise as normalise_doi
from ..identity import resolve_prefix
from ..ingest import file_without_doi
from ..refusal import Refusal
from ..schemas import ALL
from ..store import now, read_json, write_json
from .library import open_store


def cmd_analyse(args) -> dict:
    cfg, store = open_store()
    if args.ids:
        papers = [resolve_prefix(i, store.library_ids()) for i in args.ids]
    elif args.select:
        papers = runner.select(store, args.select)
    else:
        raise Refusal("nothing_to_analyse", "paper ids, or one of --pending / --stale / --parked",
                      "paperbank analyse --pending")
    if args.limit:
        papers = papers[: args.limit]
    return analyse_papers(cfg, store, papers, args.jobs or cfg["pi"]["jobs"])


def analyse_papers(cfg, store, papers: list[str], jobs: int) -> dict:
    results = runner.analyse(store, cfg, papers, jobs)
    try:
        with store.lock(wait_s=60):
            index = index_mod.refresh(store)
    except Refusal:
        index = "deferred: another writer holds the lock; the next ingest or `paperbank reindex` indexes these"
    done = sum(r["status"] == "done" for r in results)
    return {"requested": len(papers), "done": done, "parked": len(results) - done, "index": index,
            "results": results}


NO_DOI_FIX = 'paperbank review resolve {} --no-doi --title "<title>" --author "<Given Family>" --year <YYYY> --kind manual'


def resolve_without_doi(cfg, store, paper: str, args) -> dict:
    """File a review item that has no DOI of its own (a manual, thesis, report, book, lecture or any other kind) under the metadata given."""
    if args.doi:
        raise Refusal("conflicting_args", "either --doi or --no-doi, not both",
                      f"paperbank review resolve {paper[:12]} --doi {args.doi}")
    missing = []
    for flag, value in (("--title", args.title), ("--year", args.year)):
        if not value:
            missing.append(flag)
    if missing:
        raise Refusal("missing_args", f"{', '.join(missing)} for a document filed without a DOI",
                      NO_DOI_FIX.format(paper[:12]))
    item = csl_mod.stated(paper, title=args.title, authors=args.author or [], issued=args.year, kind=args.kind,
                          url=args.url, version=args.version, publisher=args.publisher)
    with store.lock():
        return file_without_doi(store, cfg, paper, item)


def cmd_review(args) -> dict:
    cfg, store = open_store()
    if args.action == "list":
        out = []
        for paper in store.review_ids():
            folder = store.review_dir(paper)
            record = read_json(folder / "record.json") or {}
            out.append({"id": paper, "source_name": record.get("file", {}).get("source_name"),
                        "reason": read_json(folder / "reason.json")})
        return {"count": len(out), "papers": out}
    if not args.id:
        raise Refusal("missing_args", "a review id", f"paperbank review {args.action} <id>")
    if args.action == "reopen":
        return reopen(store, resolve_prefix(args.id, store.library_ids()))
    paper = resolve_prefix(args.id, store.review_ids())
    folder = store.review_dir(paper)
    if args.action == "discard":
        if not args.confirm:
            raise Refusal("needs_confirm", "--confirm, because discard deletes the PDF",
                          f"paperbank review discard {paper[:12]} --confirm")
        with store.lock():
            store.log("ingest", {"action": "review-discarded", "id": paper})
            shutil.rmtree(folder)
        return {"id": paper, "discarded": True}
    if args.no_doi:
        return resolve_without_doi(cfg, store, paper, args)
    record = read_json(folder / "record.json") or {}
    if getattr(args, "supplement_of", None):
        sidecar = {**record.get("file", {}), **supplement_sidecar(store, paper, args.supplement_of)}
    elif args.doi:
        sidecar = {**record.get("file", {}), "doi": normalise_doi(args.doi)}
    else:
        raise Refusal("missing_args", "--doi for the paper, --supplement-of its article, or --no-doi with its title, author and year",
                      f"paperbank review resolve {paper[:12]} --doi 10.xxxx/...   or   paperbank review resolve {paper[:12]} --supplement-of <library id>   or   {NO_DOI_FIX.format(paper[:12])}")
    with store.lock():
        shutil.copy2(folder / "paper.pdf", store.inbox / f".{paper}.pdf.part")
        write_json(store.inbox / f"{paper}.json", sidecar)
        os.replace(store.inbox / f".{paper}.pdf.part", store.inbox / f"{paper}.pdf")
        shutil.rmtree(folder)
    return {"id": paper, "requeued": True, "doi": sidecar["doi"], "supplement_of": sidecar.get("supplement_of"),
            "next": "paperbank ingest"}


def supplement_sidecar(store, paper: str, article_prefix: str) -> dict:
    """The inbox sidecar that files a review item as a supplement of a library article: the article's DOI, which page 1 of a supplement usually prints, and `supplement_of`, its id."""
    article = resolve_prefix(article_prefix, store.library_ids())
    doi = (read_json(store.paper_dir(article) / "record.json")["csl"].get("DOI") or "").lower()
    if not doi:
        raise Refusal("article_without_doi", f"a DOI on the article {article[:12]}, which the supplement is filed under",
                      f"paperbank review resolve {paper[:12]} --doi <the supplement's DOI> && paperbank ingest && paperbank link-si <its id> {article[:12]}")
    return {"doi": doi, "supplement_of": article}


def reopen(store, paper: str) -> dict:
    """Move a library paper filed under the wrong DOI back to review/. Its id (the PDF's sha256) stays; its citation record, by-name link and index entry go, and so does the analysis written under the wrong title once `review resolve` refiles it."""
    folder = store.paper_dir(paper)
    with store.lock():
        record = read_json(folder / "record.json")
        previous = {"previous_doi": record["csl"].get("DOI"), "previous_title": record["csl"].get("title"),
                    "previous_by_name": record.get("by_name"), "previous_resolution": record.get("resolution")}
        store.unlink_by_name(paper)
        os.replace(folder, store.review_dir(paper))
        folder = store.review_dir(paper)
        write_json(folder / "reason.json", {"reason": "reopened", **previous, "at": now()})
        write_json(folder / "record.json", {"schema": record["schema"], "id": paper, "kind": "unresolved",
                                            "file": record["file"], "text": {"engine": record["text"]["engine"]}})
        store.event(folder, "reopened", previous_doi=previous["previous_doi"] or "")
        store.log("ingest", {"action": "reopened", "id": paper, "previous_doi": previous["previous_doi"]})
        conn = index_mod.connect(store.index_path)
        with index_mod.filing(store, conn):
            index_mod.delete(conn, paper)
        conn.close()
    return {"id": paper, "reopened": True, **previous,
            "next": f"paperbank review resolve {paper[:12]} --doi 10.xxxx/... && paperbank ingest",
            "next_without_doi": NO_DOI_FIX.format(paper[:12])}


def cmd_link_si(args) -> dict:
    _, store = open_store()
    si = resolve_prefix(args.si, store.library_ids())
    parent = resolve_prefix(args.parent, store.library_ids())
    folder = store.paper_dir(si)
    with store.lock():
        record = read_json(folder / "record.json")
        record["kind"] = "supporting-information"
        record["parent"] = parent
        write_json(folder / "record.json", record)
        store.event(folder, "linked-parent", parent=parent, manual=True)
        index_mod.refresh(store)
    return {"si": si, "parent": parent}


def cmd_schema(args) -> dict:
    if args.name not in ALL:
        raise Refusal("unknown_schema", f"one of {sorted(ALL)}", "paperbank schema record")
    return json.loads(json.dumps(ALL[args.name]))
