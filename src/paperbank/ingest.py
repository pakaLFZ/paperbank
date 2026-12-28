"""Inbox to library: identify, deduplicate, resolve, extract, file, index.

Nothing is deleted except an incoming copy whose bytes (sha256) or confirmed DOI already
belong to a library paper, and an accepted manuscript replaced by its publisher version. A DOI duplicate is
deleted only when its page count is within the policy's `duplicate_pages_diff_max` of the stored paper's, and
its sha256, size, pages and source name are written into the stored paper's events.jsonl. A supplement (marked by
its page 1, by its file name when its DOI is already filed, or stated with `supplement_of`) is filed as its own
item under its article. Every other doubt goes to review/.
"""

from __future__ import annotations

import json
import os
import shutil
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from . import csl as csl_mod
from . import doi as doi_mod
from . import index as index_mod
from . import pdftext, resolver
from .identity import is_paper_id, paper_id
from .match import (duplicate_action, has_marker, long_document_doubt, supplement_filename, supplement_marker,
                    title_found, title_match, without_related_blocks)
from .pages import tag, untag
from .policy import setting
from .refusal import Refusal
from .store import Store, now, read_json, write_json

MAX_DOI_TRIES = 6
MAX_ERRORS = 3


def extract_pages(cfg: dict, pdf: Path) -> tuple[list[str], str, str, list[str]]:
    """(pages, raw text of pages 1-2, engine and version, problems met on the way)."""
    problems = []
    for engine in (cfg["engine"], cfg.get("fallback_engine")):
        if not engine:
            continue
        try:
            pages, head_raw = pdftext.extract(str(pdf), engine, cfg["engine_timeout_s"], cfg["engine_threads"])
            return pages, head_raw, pdftext.engine_version(engine), problems
        except Exception as err:
            problems.append(str(err))
    return [], "", "", problems


def resolve(pages: list[str], head_raw: str, source_name: str, cfg: dict, policy: dict,
            forced: str | None = None, suggested: str | None = None) -> dict:
    """Return {"raw", "item", "method", "title_match", "confirmed", "candidates"} (raw/item may be None).

    A forced DOI (from `paperbank review resolve --doi`) is accepted without the title check; a suggested DOI (from a person's own records, such as a Zotero item) is tried first and needs the title check like any other. Everything else is
    read from pages 1-2 cut at a publisher's related-articles box, so neither a DOI nor a title from that box can
    resolve or confirm the paper; DOIs on the cover page's own citation line are tried first.
    """
    related = policy["related_block_patterns"]
    head_pages = [without_related_blocks(page, related) for page in pages[:2]]
    for raw_page in head_raw.split("\f"):
        head_pages.append(without_related_blocks(raw_page, related))
    head = "\n".join(head_pages)
    if forced:
        got = resolver.csl_for_doi(forced, cfg.get("mailto"))
        if got:
            return {"raw": got[0], "item": got[1], "method": "manual", "title_match": None, "confirmed": True,
                    "candidates": [forced]}
    first = head_pages[0] if pages else ""
    mailto = cfg.get("mailto")
    found_dois = doi_mod.cited(head, policy["cite_line_patterns"])
    for doi in doi_mod.candidates(head):
        if doi not in found_dois:
            found_dois.append(doi)
    candidates = doi_mod.without_si_suffix(found_dois, policy["si_doi_suffixes"])
    from_name = doi_mod.from_filename(source_name or "")
    if from_name and from_name not in candidates:
        candidates.append(from_name)
    if suggested and suggested.lower() not in candidates:
        candidates.insert(0, suggested.lower())
    best = {"raw": None, "item": None, "method": None, "title_match": 0.0, "confirmed": False,
            "candidates": candidates}
    for doi in candidates[:MAX_DOI_TRIES]:
        got = resolver.csl_for_doi(doi, mailto)
        if not got:
            continue
        raw, item = got
        score = title_match(csl_mod.first(item.get("title")) or "", head)
        method = "doi-filename" if doi == from_name and doi not in doi_mod.candidates(head) else "doi-page"
        if score > best["title_match"]:
            best.update(raw=raw, item=item, method=method, title_match=round(score, 3))
        if score >= policy["title_match_min"]:
            best["confirmed"] = True
            return best
    for arxiv in doi_mod.arxiv_candidates(head, source_name):
        got = resolver.csl_for_doi(doi_mod.arxiv_doi(arxiv), mailto) or resolver.csl_for_arxiv(arxiv)
        if got and title_match(csl_mod.first(got[1].get("title")) or "", head) >= policy["title_match_min"]:
            return {**best, "raw": got[0], "item": got[1], "method": "arxiv", "confirmed": True, "title_match": 1.0}
    query = " ".join(first.replace("#", " ").split())[:400]
    hits = resolver.crossref_title_query(query, mailto) if query else []
    together_min = setting(policy, "searched_title_together_min")
    words_min = setting(policy, "searched_title_words_min")
    tried: list[str] = []
    for hit in sorted(hits, key=lambda h: h.get("type") != "journal-article"):
        title = csl_mod.first(hit.get("title")) or ""
        score = title_match(title, head)
        doi = doi_mod.without_si_suffix([hit.get("DOI", "").lower()], policy["si_doi_suffixes"])[0]
        if score >= policy["title_match_min"] and title_found(title, head, together_min, words_min) and doi and doi not in tried:
            tried.append(doi)
            got = resolver.csl_for_doi(doi, mailto)
            if got:
                return {**best, "raw": got[0], "item": got[1], "method": "title-query",
                        "title_match": round(score, 3), "confirmed": True}
    return best


class Ingest:
    def __init__(self, store: Store, cfg: dict) -> None:
        self.store = store
        self.cfg = cfg
        self.policy = store.policy()
        self.conn = index_mod.connect(store.index_path)

    def run(self, dry_run: bool = False) -> list[dict]:
        """Text extraction and DOI resolution run on `ingest_jobs` papers at once; filing stays one at a time,
        in arrival order, so this process remains the only writer. PDFs that land in inbox/ while the run is
        filing join it, so a stream of uploads keeps every worker busy."""
        if dry_run:
            return [{"source": p.name, "action": "pending"} for p in self.waiting()]
        results = []
        seen: set[Path] = set()
        prepared: list = []
        with ThreadPoolExecutor(max_workers=max(1, self.cfg["ingest_jobs"])) as pool:
            while True:
                for pdf in self.waiting():
                    if pdf not in seen:
                        seen.add(pdf)
                        prepared.append((pdf, pool.submit(self.prepare, pdf)))
                if not prepared:
                    break
                pdf, future = prepared.pop(0)
                try:
                    result = self.one(pdf, future.result())
                except Exception as err:
                    result = self.failed(pdf, err)
                self.store.log("ingest", result)
                results.append(result)
        self.conn.close()
        index_mod.refresh(self.store)
        return results

    def waiting(self) -> list[Path]:
        return sorted(p for p in self.store.inbox.glob("*.pdf") if not p.name.startswith("."))

    def failed(self, pdf: Path, err: Exception) -> dict:
        counts_path = self.store.root / "log" / "ingest-errors.json"
        counts = read_json(counts_path, {})
        counts[pdf.name] = counts.get(pdf.name, 0) + 1
        write_json(counts_path, counts)
        result = {"source": pdf.name, "action": "error", "error": f"{type(err).__name__}: {err}",
                  "attempt": counts[pdf.name]}
        if counts[pdf.name] >= MAX_ERRORS and pdf.exists():
            data = pdf.read_bytes()
            self.to_review(pdf, paper_id(data), self.sidecar(pdf), [], "", {"reason": "repeated_ingest_error",
                                                                         "error": result["error"]})
            result["action"] = "review"
        return result

    def sidecar(self, pdf: Path) -> dict:
        meta = read_json(pdf.with_suffix(".json"), {}) or {}
        clean = {k: v.strip("\x00 ") if isinstance(v, str) else v for k, v in meta.items()}
        out = {"source_name": clean.get("source_name") or pdf.name, "downloaded_at": clean.get("downloaded_at"),
               "host_url": clean.get("host_url"), "received_at": now()}
        for key in ("doi", "doi_suggested", "supplement_of"):
            if clean.get(key):
                out[key] = clean[key]
        return out

    def drop_incoming(self, pdf: Path) -> None:
        pdf.unlink()
        side = pdf.with_suffix(".json")
        if side.exists():
            side.unlink()

    def doi_owner(self, doi: str) -> str | None:
        row = self.conn.execute("SELECT id FROM papers WHERE doi = ? AND kind = 'paper'", (doi,)).fetchone()
        return row[0] if row else None

    def known(self, pid: str) -> bool:
        return self.store.paper_dir(pid).is_dir() or self.store.review_dir(pid).is_dir()

    def prepare(self, pdf: Path) -> dict:
        """Everything about one incoming PDF that writes nothing: identity, page text and registry record."""
        data = pdf.read_bytes()
        pid = paper_id(data)
        meta = self.sidecar(pdf)
        if self.known(pid):
            return {"data": data, "pid": pid, "meta": meta}
        pages, head_raw, engine, problems = extract_pages(self.cfg, pdf)
        found = resolve(pages, head_raw, meta["source_name"], self.cfg, self.policy, forced=meta.get("doi"),
                        suggested=meta.get("doi_suggested")) \
            if pages else None
        return {"data": data, "pid": pid, "meta": meta, "pages": pages, "head_raw": head_raw, "engine": engine,
                "problems": problems, "found": found}

    def one(self, pdf: Path, prepared: dict) -> dict:
        data, pid, meta = prepared["data"], prepared["pid"], prepared["meta"]
        result = {"source": meta["source_name"], "id": pid}
        if is_paper_id(pdf.stem) and pdf.stem != pid:
            result["warning"] = f"file name sha {pdf.stem[:12]} differs from content sha"
        if self.known(pid):
            self.drop_incoming(pdf)
            return {**result, "action": "duplicate-deleted", "by": "sha256"}
        pages, head_raw, engine, problems, found = (prepared[k] for k in ("pages", "head_raw", "engine", "problems",
                                                                          "found"))
        if not pages:
            self.to_review(pdf, pid, meta, [], "", {"reason": "text_extraction_failed", "problems": problems})
            return {**result, "action": "review", "reason": "text_extraction_failed"}
        si_marker = supplement_marker(pages[0], head_raw.split("\f")[0], self.policy)
        is_ms = has_marker(pages[0] + "\n" + head_raw[:4000], self.policy["manuscript_patterns"]) is not None
        resolution = {"method": found["method"], "doi_candidates": found["candidates"],
                      "title_match": found["title_match"], "confirmed": found["confirmed"]}
        extra = {"engine": engine, "engine_problems": problems}
        if not found["confirmed"]:
            reason = "no_doi_found" if not found["candidates"] else "doi_not_confirmed_by_title"
            self.to_review(pdf, pid, meta, pages, engine, {"reason": reason, **resolution}, found)
            return {**result, "action": "review", "reason": reason}
        item = found["item"]
        resolution.update(registry=resolver.registry_of(item), fetched_at=now())
        doi = (item.get("DOI") or "").lower() or None
        owner = self.doi_owner(doi) if doi else None
        stated_parent = meta.get("supplement_of")
        if stated_parent and not self.store.paper_dir(stated_parent).is_dir():
            self.to_review(pdf, pid, meta, pages, engine, {"reason": "supplement_parent_missing",
                                                           "supplement_of": stated_parent, **resolution}, found)
            return {**result, "action": "review", "reason": "supplement_parent_missing"}
        if not si_marker and owner and not stated_parent:
            si_marker = supplement_filename(meta["source_name"], self.policy)
        if stated_parent or si_marker:
            parent = stated_parent or owner
            resolution["supplement_by"] = "stated" if stated_parent else si_marker
            record = self.record(pid, data, meta, pages, extra, resolution, self.si_csl(item, pid),
                                 kind="supporting-information", parent=parent, parent_doi=doi, manuscript=False)
            self.add(pdf, record, pages, found["raw"])
            return {**result, "action": "added", "kind": "supporting-information", "parent": parent,
                    "parent_doi": doi}
        doubt = None if found["method"] == "manual" else long_document_doubt(pages, item, self.policy)
        if doubt:
            self.to_review(pdf, pid, meta, pages, engine, {**doubt, "doi": doi, **resolution}, found)
            return {**result, "action": "review", "reason": doubt["reason"]}
        record = self.record(pid, data, meta, pages, extra, resolution, csl_mod.stored(item, pid),
                             kind="paper", parent=None, parent_doi=None, manuscript=is_ms)
        if owner:
            existing = read_json(self.store.paper_dir(owner) / "record.json")
            decision = duplicate_action(incoming_manuscript=is_ms, existing_manuscript=existing.get("manuscript", False),
                                        policy_dedupe=self.policy["dedupe"])
            stored_pages = existing.get("file", {}).get("pages") or 0
            if decision["action"] == "delete-incoming" and \
                    abs(len(pages) - stored_pages) > self.policy["duplicate_pages_diff_max"]:
                decision = {"action": "review", "reason": "doi_duplicate_different_length"}
            if decision["action"] == "delete-incoming":
                self.store.event(self.store.paper_dir(owner), "duplicate-deleted", sha256=pid, bytes=len(data),
                                 pages=len(pages), source=meta["source_name"], reason=decision["reason"])
                self.drop_incoming(pdf)
                return {**result, "action": "duplicate-deleted", "by": "doi", "doi": doi, "duplicate_of": owner,
                        "reason": decision["reason"]}
            if decision["action"] == "review":
                self.to_review(pdf, pid, meta, pages, engine, {"reason": decision["reason"], "duplicate_of": owner,
                                                               **resolution}, found)
                return {**result, "action": "review", "reason": decision["reason"]}
            self.add(pdf, record, pages, found["raw"])
            self.remove(owner, decision["reason"], replaced_by=pid)
            return {**result, "action": "added", "doi": doi, "replaced": owner, "reason": decision["reason"]}
        self.add(pdf, record, pages, found["raw"])
        linked = self.link_waiting_si(pid, doi) if doi else []
        return {**result, "action": "added", "doi": doi, **({"linked_si": linked} if linked else {})}

    def si_csl(self, item: dict, pid: str) -> dict:
        base = csl_mod.stored(item, pid)
        parent_title = base.get("title") or ""
        out = {k: base[k] for k in ("author", "issued", "container-title", "container-title-short", "publisher")
               if k in base}
        out.update(id=pid, type="document", title=f"Supporting Information: {parent_title}")
        out["citation-key"] = csl_mod.citation_key(out) + "SI"
        return out

    def record(self, pid, data, meta, pages, extra, resolution, item, *, kind, parent, parent_doi, manuscript):
        record = {"schema": "paperbank.record/1", "id": pid, "kind": kind, "parent": parent, "manuscript": manuscript,
                  "file": {"sha256": pid, "bytes": len(data), "pages": len(pages), **meta},
                  "csl": item, "resolution": resolution,
                  "text": {"engine": extra["engine"], "engine_problems": extra["engine_problems"],
                           "chars": sum(len(p) for p in pages),
                           "low_text_pages": [n for n, p in enumerate(pages, 1) if len(p.strip()) < 50]}}
        if parent_doi:
            record["parent_doi"] = parent_doi
        record["by_name"] = csl_mod.by_name(item, pid)
        return record

    def add(self, pdf: Path, record: dict, pages: list[str], raw: bytes | None, carried: tuple[Path, ...] = (),
            event: str = "added") -> None:
        """File one PDF; `carried` files (a review folder's events.jsonl and tags.json) are kept in the new folder."""
        pid = record["id"]
        stage = self.store.staging(pid)
        if raw:
            (stage / "crossref.json").write_bytes(raw)
            record["resolution"]["raw_sha256"] = paper_id(raw)
        (stage / "pages.txt").write_text(tag(pages), encoding="utf-8")
        write_json(stage / "record.json", record)
        write_json(stage / "tags.json", [])
        for path in carried:
            if path.is_file():
                shutil.copy2(path, stage / path.name)
        shutil.copy2(pdf, stage / "paper.pdf")
        if paper_id((stage / "paper.pdf").read_bytes()) != pid:
            shutil.rmtree(stage)
            raise RuntimeError("copied PDF does not match its sha256")
        self.store.event(stage, event, source=record["file"]["source_name"])
        self.store.commit_folder(stage, self.store.paper_dir(pid))
        self.drop_incoming(pdf)
        self.store.link_by_name(record["by_name"], pid)
        with index_mod.filing(self.store, self.conn):
            index_mod.upsert(self.conn, self.store.paper_dir(pid))

    def remove(self, paper: str, reason: str, replaced_by: str) -> None:
        self.store.log("ingest", {"action": "deleted-existing", "id": paper, "reason": reason,
                                  "replaced_by": replaced_by})
        self.store.unlink_by_name(paper)
        self.store.remove_folder(self.store.paper_dir(paper))
        with index_mod.filing(self.store, self.conn):
            index_mod.delete(self.conn, paper)

    def link_waiting_si(self, pid: str, doi: str) -> list[str]:
        rows = self.conn.execute("SELECT id FROM papers WHERE kind = 'supporting-information' AND parent IS NULL"
                                 ).fetchall()
        linked = []
        for (si,) in rows:
            folder = self.store.paper_dir(si)
            record = read_json(folder / "record.json")
            if record.get("parent_doi") == doi:
                record["parent"] = pid
                write_json(folder / "record.json", record)
                self.store.event(folder, "linked-parent", parent=pid)
                with index_mod.filing(self.store, self.conn):
                    index_mod.upsert(self.conn, folder)
                linked.append(si)
        return linked

    def to_review(self, pdf: Path, pid: str, meta: dict, pages: list[str], engine: str, reason: dict,
                  found: dict | None = None) -> None:
        folder = self.store.review_dir(pid)
        folder.mkdir(parents=True, exist_ok=True)
        shutil.copy2(pdf, folder / "paper.pdf")
        if pages:
            (folder / "pages.txt").write_text(tag(pages), encoding="utf-8")
        if found and found.get("raw"):
            (folder / "crossref.json").write_bytes(found["raw"])
        write_json(folder / "reason.json", {**reason, "at": now()})
        write_json(folder / "record.json", {"schema": "paperbank.record/1", "id": pid, "kind": "unresolved",
                                            "file": {"sha256": pid, "pages": len(pages), **meta},
                                            "text": {"engine": engine}})
        self.store.event(folder, "review", **{k: v for k, v in reason.items() if isinstance(v, (str, int, float))})
        if paper_id((folder / "paper.pdf").read_bytes()) == pid:
            self.drop_incoming(pdf)


def file_without_doi(store: Store, cfg: dict, paper: str, item: dict) -> dict:
    """File a review/ item under citation metadata a person states (`review resolve --no-doi`), for a document with no DOI of its own. Its id stays the sha256 of the PDF; its page text is the review folder's, or is extracted now. The caller holds the store's write lock."""
    folder = store.review_dir(paper)
    pdf = folder / "paper.pdf"
    data = pdf.read_bytes()
    if paper_id(data) != paper:
        raise Refusal("pdf_changed", f"review/{paper}/paper.pdf whose sha256 is its folder name",
                      f"paperbank review discard {paper[:12]} --confirm  # then add the PDF to inbox/ again")
    old = read_json(folder / "record.json") or {}
    engine = (old.get("text") or {}).get("engine") or ""
    problems: list[str] = []
    if (folder / "pages.txt").is_file():
        pages = untag((folder / "pages.txt").read_text(encoding="utf-8"))
    else:
        pages, _, engine, problems = extract_pages(cfg, pdf)
    if not pages:
        raise Refusal("no_text", f"page text for {paper[:12]} (extraction failed: {'; '.join(problems)})",
                      "paperbank doctor  # check the text engines, then rerun this resolve")
    meta = {}
    for key, value in (old.get("file") or {}).items():
        if key not in ("sha256", "bytes", "pages"):
            meta[key] = value
    resolution = {"method": "stated-no-doi", "confirmed": True, "stated_at": now(),
                  "review_reason": read_json(folder / "reason.json")}
    ingest = Ingest(store, cfg)
    record = ingest.record(paper, data, meta, pages, {"engine": engine, "engine_problems": problems}, resolution,
                           item, kind="paper", parent=None, parent_doi=None, manuscript=False)
    ingest.add(pdf, record, pages, None, carried=(folder / "events.jsonl", folder / "tags.json"),
               event="filed-without-doi")
    ingest.conn.close()
    store.log("ingest", {"action": "filed-without-doi", "id": paper, "title": item.get("title")})
    shutil.rmtree(folder)
    return {"id": paper, "action": "added", "doi": None, "title": item.get("title"), "by_name": record["by_name"]}
