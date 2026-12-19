"""paperbank zotero import: a Zotero library's PDFs filed into this library through the drop-in (notes/dropin.py), then their Zotero annotations and notes written into notes.db once each paper is known. A PDF's Zotero DOI is tried first, with the title check; when no DOI is found the paper is filed under its Zotero title, authors and year, as a person's own record. Imported papers are not analysed. Zotero itself is only read.

One import runs at a time per library; `state()` says how far it has gone, for the Settings page's progress bar.
"""

from __future__ import annotations

import re
import threading
import time
from pathlib import Path

from ..csl import citation_key
from ..identity import paper_id
from ..refusal import Refusal
from ..store import now
from . import library, marks

CSL_TYPE = {
    "journalArticle": "article-journal",
    "magazineArticle": "article-magazine",
    "newspaperArticle": "article-newspaper",
    "preprint": "article",
    "book": "book",
    "bookSection": "chapter",
    "conferencePaper": "paper-conference",
    "thesis": "thesis",
    "report": "report",
    "manuscript": "manuscript",
    "webpage": "webpage",
    "presentation": "speech",
    "patent": "patent",
    "computerProgram": "software",
    "dataset": "dataset",
    "encyclopediaArticle": "entry-encyclopedia",
    "dictionaryEntry": "entry-dictionary",
    "standard": "standard",
}
CSL_FIELD = {
    "publicationTitle": "container-title",
    "bookTitle": "container-title",
    "proceedingsTitle": "container-title",
    "volume": "volume",
    "issue": "issue",
    "pages": "page",
    "publisher": "publisher",
    "university": "publisher",
    "institution": "publisher",
    "place": "publisher-place",
    "url": "URL",
    "abstractNote": "abstract",
    "edition": "edition",
}
CSL_ROLE = {
    "author": "author",
    "editor": "editor",
    "bookAuthor": "container-author",
    "translator": "translator",
}
FILED = ("added", "duplicate", "review")
POLL_SECONDS = 0.5


def stated_record(item: dict | None, name: str) -> dict:
    """A Zotero item as the CSL-JSON a person states (csl.stated's shape), with no DOI: it is used only when no DOI was found."""
    fields = (item or {}).get("fields", {})
    record = {"type": CSL_TYPE.get((item or {}).get("type"), "document"), "title": fields.get("title") or Path(name).stem}
    for creator in (item or {}).get("creators", []):
        role = CSL_ROLE.get(creator["role"])
        if role:
            person = {key: value for key, value in creator.items() if key != "role"}
            record.setdefault(role, []).append(person)
    record.setdefault("author", [])
    year = re.match(r"(\d{4})", fields.get("date") or "")
    if year and year[1] != "0000":
        record["issued"] = {"date-parts": [[int(year[1])]]}
    for zotero_field, csl_field in CSL_FIELD.items():
        if fields.get(zotero_field) and csl_field not in record:
            record[csl_field] = fields[zotero_field]
    record["citation-key"] = citation_key(record)
    return record


class ZoteroImport:
    def __init__(self, store) -> None:
        self.store = store
        self.guard = threading.Lock()
        self.status = {"running": False, "phase": None, "done": 0, "total": 0, "summary": None, "error": None}

    def state(self) -> dict:
        with self.guard:
            return dict(self.status)

    def set(self, **changes) -> None:
        with self.guard:
            self.status.update(changes)

    def start(self, folder: Path, notes_for, reference_for, linked_base: Path | None = None) -> dict:
        with self.guard:
            if self.status["running"]:
                raise Refusal("import_running", "no Zotero import running in this library", "wait for the one running to end")
            self.status = {"running": True, "phase": "reading", "done": 0, "total": 0, "summary": None, "error": None}
        threading.Thread(target=self.guarded, args=(folder, notes_for, reference_for, linked_base), daemon=True).start()
        return self.state()

    def guarded(self, folder, notes_for, reference_for, linked_base) -> None:
        try:
            self.run(folder, notes_for, reference_for, linked_base)
        except Refusal as refusal:
            self.set(running=False, phase="failed", error=refusal.as_dict())
        except Exception as error:
            self.set(running=False, phase="failed", error={"code": "import_failed", "missing": f"{type(error).__name__}: {error}"})

    def run(self, folder: Path, notes_for, reference_for, linked_base: Path | None = None) -> dict:
        """Import everything; returns the summary. `notes_for()` opens notes.db, `reference_for(paper)` gives a note's reference text."""
        from ..notes.dropin import dropin_for

        try:
            import pymupdf
        except ImportError:
            raise Refusal("missing_extra", "pymupdf, to place Zotero's marks on the page", "pip install 'paperbank[pymupdf]'") from None
        self.set(running=True, phase="reading")
        found = library.read(Path(folder).expanduser(), linked_base)
        papers: dict[str, dict] = {}
        skipped = {}
        for each in found["skipped"]:
            skipped[each["why"]] = skipped.get(each["why"], 0) + 1
        self.set(phase="filing", total=len(found["attachments"]), done=0)
        drop = dropin_for(self.store)
        for each in found["attachments"]:
            data = each["file"].read_bytes()
            if not data.startswith(b"%PDF-"):
                skipped["not a PDF"] = skipped.get("not a PDF", 0) + 1
                continue
            paper = paper_id(data)
            if paper not in papers:
                doi = ((each["item"] or {}).get("fields") or {}).get("DOI")
                drop.take(each["name"], data, stated=stated_record(each["item"], each["name"]), doi_suggested=doi, analyse=False)
                papers[paper] = {"file": each["file"], "found": []}
            papers[paper]["found"].append(each)
        self.set(total=len(papers))
        while True:
            statuses = {}
            for entry in drop.state()["files"]:
                if entry["id"] in papers:
                    statuses[entry["id"]] = entry
            settled = [p for p in papers if statuses.get(p, {}).get("status") not in ("waiting", "filing")]
            self.set(done=len(settled))
            if len(settled) == len(papers):
                break
            time.sleep(POLL_SECONDS)
        summary = {"pdfs": len(papers), "added": 0, "already_here": 0, "review": 0, "other_copy_kept": 0, "errors": 0,
                   "marks": 0, "left_out": {}, "skipped": skipped, "folder": str(folder), "at": now()}
        self.set(phase="marks", done=0, total=len(papers))
        notes = notes_for()
        try:
            for n, (paper, held) in enumerate(papers.items(), start=1):
                entry = statuses[paper]
                status = entry["status"]
                if status == "added":
                    summary["added"] += 1
                elif status == "duplicate" and entry.get("same_as"):
                    summary["other_copy_kept"] += 1
                elif status == "duplicate":
                    summary["already_here"] += 1
                elif status == "review":
                    summary["review"] += 1
                else:
                    summary["errors"] += 1
                if status in FILED and not (status == "duplicate" and entry.get("same_as")):
                    reference = reference_for(paper)
                    with pymupdf.open(held["file"]) as document:
                        for each in held["found"]:
                            made, problems = marks.from_zotero(document, paper, each["library"], each)
                            for note in made:
                                notes.create(note, "user", reference)
                                summary["marks"] += 1
                            for problem in problems:
                                summary["left_out"][problem] = summary["left_out"].get(problem, 0) + 1
                self.set(done=n)
        finally:
            notes.close()
        self.set(running=False, phase="done", summary=summary)
        return summary


IMPORTS: dict[str, ZoteroImport] = {}


def import_for(store) -> ZoteroImport:
    key = str(store.root)
    if key not in IMPORTS:
        IMPORTS[key] = ZoteroImport(store)
    return IMPORTS[key]
