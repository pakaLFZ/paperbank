"""PDFs dropped on the Library page (one file, many, or folders). Each is written into inbox/ with a sidecar naming the file as it was dropped, and filed by `paperbank ingest` in a child process. A dropped PDF whose DOI is not found (review reason `no_doi_found` or `doi_not_confirmed_by_title`) is filed into the library without a DOI, titled by the PDF's own title field or else its file name, with no year; the papers added are then analysed by a detached `paperbank analyse <ids>`. One ingest runs at a time and files dropped during it join that run; each file is listed before it lands in inbox/, so the run that files it can report it."""

from __future__ import annotations

import json
import re
import subprocess
import sys
import threading
from pathlib import Path
from urllib.parse import unquote

from .. import config as config_mod
from ..csl import stated
from ..identity import paper_id
from ..ingest import file_without_doi
from ..portable import detached, utf8_env
from ..refusal import Refusal
from ..store import now

MAX_PDF_BYTES = 512 * 2**20
CLI = [sys.executable, "-m", "paperbank.cli.main"]
NO_DOI_REASONS = ("no_doi_found", "doi_not_confirmed_by_title")
STATUS_OF_ACTION = {
    "added": "added",
    "review": "review",
    "duplicate-deleted": "duplicate",
    "error": "error",
}


def pdf_title(pdf: Path) -> str | None:
    try:
        import pymupdf
    except ImportError:
        return None
    try:
        with pymupdf.open(pdf) as document:
            title = ((document.metadata or {}).get("title") or "").strip()
    except Exception:
        return None
    if len(title) < 12 or re.match(r"(?i)(microsoft word|untitled|\S+\.(docx?|tex|pdf)$)", title):
        return None
    return title


class Dropin:
    def __init__(self, store) -> None:
        self.store = store
        self.guard = threading.Lock()
        self.files: dict[str, dict] = {}
        self.stated: dict[str, dict | None] = {}
        self.unanalysed: set[str] = set()
        self.running = False

    def state(self) -> dict:
        with self.guard:
            return {"running": self.running, "files": list(self.files.values())}

    def take(self, raw_name: str, data: bytes, stated: dict | None = None, doi_suggested: str | None = None,
             analyse: bool = True) -> dict:
        """File one PDF. `stated` is a person's own record of it (from Zotero): its DOI is tried first (`doi_suggested`, with the title check), and when no DOI is found the paper is filed under that record instead of its PDF title. `analyse` False leaves the paper unanalysed."""
        name = Path(unquote(raw_name or "")).name or "dropped.pdf"
        if not data.startswith(b"%PDF-"):
            raise Refusal("not_a_pdf", f"a PDF file ({name} does not start with %PDF-)",
                          "drop a .pdf file on the Library page")
        paper = paper_id(data)
        target = self.store.inbox / f"{paper}.pdf"
        partial = self.store.inbox / f".{paper}.partial"
        partial.write_bytes(data)
        sidecar = {
            "source_name": name,
            "downloaded_at": now(),
        }
        if doi_suggested:
            sidecar["doi_suggested"] = doi_suggested
        target.with_suffix(".json").write_text(json.dumps(sidecar, ensure_ascii=False), encoding="utf-8")
        entry = {
            "id": paper,
            "name": name,
            "status": "waiting",
            "reason": None,
        }
        self.stated[paper] = stated
        self.unanalysed.discard(paper)
        if not analyse:
            self.unanalysed.add(paper)
        with self.guard:
            self.files[paper] = entry
            start = not self.running
            self.running = True
        partial.replace(target)
        if start:
            threading.Thread(target=self.loop, daemon=True).start()
        return entry

    def loop(self) -> None:
        while True:
            with self.guard:
                batch = []
                for entry in self.files.values():
                    if entry["status"] == "waiting":
                        entry["status"] = "filing"
                        batch.append(entry["id"])
                if not batch:
                    self.running = False
                    return
            added = []
            for result in self.ingest(batch):
                paper = result.get("id")
                with self.guard:
                    pending = paper in self.files and self.files[paper]["status"] in ("waiting", "filing")
                if not pending:
                    continue
                status = STATUS_OF_ACTION.get(result.get("action"), "error")
                reason = result.get("reason") or result.get("error")
                if status == "review" and reason in NO_DOI_REASONS:
                    status, reason = self.file_without_doi(paper)
                if status == "added" and paper not in self.unanalysed:
                    added.append(paper)
                with self.guard:
                    self.files[paper].update(status=status, reason=reason, same_as=result.get("duplicate_of"))
            with self.guard:
                for paper in batch:
                    if self.files[paper]["status"] == "filing":
                        self.files[paper].update(status="error", reason="ingest gave no result for this file")
            if added:
                self.analyse(added)

    def ingest(self, batch: list[str]) -> list[dict]:
        jobs = filing_jobs(self.store)
        done = subprocess.run([*CLI, "ingest", *(["--file-jobs", str(jobs)] if jobs else [])], stdin=subprocess.DEVNULL, capture_output=True, text=True, encoding="utf-8",
                              env=utf8_env())
        try:
            envelope = json.loads(done.stdout)
        except ValueError:
            envelope = {"ok": False, "error": {"missing": (done.stderr.strip().splitlines() or ["no output"])[-1]}}
        if envelope.get("ok"):
            return envelope["data"]["results"]
        failed = []
        for paper in batch:
            failed.append({"id": paper, "action": "error", "error": envelope["error"].get("missing")})
        return failed

    def file_without_doi(self, paper: str) -> tuple[str, str | None]:
        folder = self.store.review_dir(paper)
        name = self.files[paper]["name"]
        item = self.stated.get(paper)
        if item is None:
            title = pdf_title(folder / "paper.pdf") or Path(name).stem
            item = stated(paper, title=title, authors=[], issued=None, kind=None)
            item.pop("issued")
        else:
            item = {**item, "id": paper}
        try:
            with self.store.lock():
                file_without_doi(self.store, config_mod.load(), paper, item)
        except Refusal as refusal:
            return "review", refusal.missing
        return "added", "filed without a DOI"

    def analyse(self, papers: list[str]) -> None:
        log = self.store.root / "log" / f"dropped-analyse-{now().replace(':', '')}.json"
        log.parent.mkdir(exist_ok=True)
        with log.open("w", encoding="utf-8") as out:
            subprocess.Popen([*CLI, "analyse", *papers], stdin=subprocess.DEVNULL, stdout=out,
                             stderr=subprocess.STDOUT, **detached())


FILING_JOBS_MAX = 16


def filing_jobs(store, notes=None) -> int | None:
    """Papers read and looked up at once while dropped papers are filed (Settings, "Filing workers"; kept in notes.db as
    `ingest_jobs`); None: the config's `ingest_jobs`."""
    from .db import Notes

    value = (notes or Notes(store.root / "notes")).setting("ingest_jobs", "")
    return int(value) if value.isdigit() and 1 <= int(value) <= FILING_JOBS_MAX else None


def filing_jobs_shown(store, notes) -> int:
    """The filing workers in force: the chosen number, else the config's."""
    try:
        default = int(config_mod.load().get("ingest_jobs") or 1)
    except Refusal:
        default = 1
    return filing_jobs(store, notes) or default


def set_filing_jobs(notes, value) -> None:
    if not isinstance(value, int) or not 1 <= value <= FILING_JOBS_MAX:
        raise Refusal("bad_value", f"ingest_jobs as a whole number from 1 to {FILING_JOBS_MAX} (got {value!r})",
                      'PATCH /api/settings {"ingest_jobs": 4}')
    notes.set_setting("ingest_jobs", str(value))


DROPINS: dict[str, Dropin] = {}


def dropin_for(store) -> Dropin:
    key = str(store.root)
    if key not in DROPINS:
        DROPINS[key] = Dropin(store)
    return DROPINS[key]


def receive(handler, store) -> None:
    size = int(handler.headers.get("Content-Length") or 0)
    if size <= 0 or size > MAX_PDF_BYTES:
        raise Refusal("bad_file", f"a PDF of 1 byte to {MAX_PDF_BYTES // 2**20} MB in the request body",
                      "POST /api/inbox with the PDF's bytes and an X-Filename header")
    handler.json(dropin_for(store).take(handler.headers.get("X-Filename", ""), handler.rfile.read(size)))
