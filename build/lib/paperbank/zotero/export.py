"""paperbank zotero export: papers with their marks and notes, as a zip Zotero imports. Unzip it, then in Zotero choose File, Import..., the folder's paperbank.ris, and "Copy files to the Zotero storage folder".

Each paper is one RIS record (citeformat.to_ris) with its PDF attached (`L1`, a path beside the .ris) and each note that holds words (a comment, replies, an area's words) as a Zotero note (`N1`, HTML). The attached PDF is a copy with every mark written in as a standard PDF annotation (Highlight, Underline, Ink, Square, FreeText, Text), as the reader's "Download PDF with my marks" writes it, so Zotero shows the marks on the page; without the `[pymupdf]` extra the original PDF goes. The library's own PDFs are never changed.

One export runs at a time per library; `state()` says how far it has gone, for the Settings page's progress bar.
"""

from __future__ import annotations

import html
import re
import tempfile
import threading
import zipfile
from pathlib import Path

from ..citeformat import to_ris
from ..refusal import Refusal
from ..store import now
from .marks import shown_to_pdf

FOLDER = "paperbank-for-zotero"
WIDTH_OF_INK = 0.003


def rgb(color: str) -> tuple[float, float, float]:
    value = int(color[1:], 16)
    return ((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255


def words_of(note: dict) -> str:
    parts = [note["body"].strip()]
    for message in note.get("messages", []):
        parts.append(f"{message['author']}: {message['body'].strip()}")
    if note["tags"]:
        parts.append(" ".join("#" + tag for tag in note["tags"]))
    return "\n\n".join(part for part in parts if part)


def note_html(note: dict) -> str:
    """One paperbank note as a Zotero note: its page, its quote, its comment and its thread."""
    lines = [f"<p><b>p. {note['page']}</b> · {html.escape(note['kind'])}</p>"]
    if note["quote"]:
        lines.append(f"<blockquote><p>{html.escape(note['quote'])}</p></blockquote>")
    if note["body"].strip():
        lines.append("<p>" + html.escape(note["body"].strip()).replace("\n", "<br/>") + "</p>")
    for message in note.get("messages", []):
        lines.append(f"<p><i>{html.escape(message['author'])}</i>: " + html.escape(message["body"].strip()).replace("\n", "<br/>") + "</p>")
    if note["tags"]:
        lines.append("<p>" + html.escape(" ".join("#" + tag for tag in note["tags"])) + "</p>")
    return "".join(lines)


def box_on(page, box: list[float]):
    import pymupdf

    return pymupdf.Rect(shown_to_pdf(page, box[0], box[1]), shown_to_pdf(page, box[2], box[3])).normalize()


def annotate(pdf: Path, notes: list[dict]) -> bytes:
    """The PDF's bytes with every note written in as a PDF annotation."""
    import pymupdf

    with pymupdf.open(pdf) as document:
        for note in notes:
            if not 1 <= note["page"] <= document.page_count:
                continue
            page = document[note["page"] - 1]
            anchor = note["anchor"]
            kind = note["kind"]
            if kind in ("highlight", "underline"):
                quads = []
                for rect in anchor["rects"]:
                    quads.append(box_on(page, rect).quad)
                made = page.add_highlight_annot(quads=quads) if kind == "highlight" else page.add_underline_annot(quads=quads)
            elif kind == "ink":
                strokes = []
                for path in anchor["paths"]:
                    stroke = []
                    for x, y in path:
                        point = shown_to_pdf(page, x, y)
                        stroke.append((point.x, point.y))
                    strokes.append(stroke)
                made = page.add_ink_annot(strokes)
                made.set_border(width=(anchor.get("width") or WIDTH_OF_INK) * page.rect.width)
            elif kind == "region":
                made = page.add_rect_annot(box_on(page, anchor["box"]))
                made.set_border(width=1.5)
            elif kind == "text":
                size = (anchor.get("size") or 0.014) * page.rect.height
                made = page.add_freetext_annot(box_on(page, anchor["box"]), note["body"], fontsize=size, text_color=rgb(note["color"]))
            elif kind == "note":
                made = page.add_text_annot(shown_to_pdf(page, *anchor["point"]), words_of(note) or " ", icon="Comment")
            else:
                continue
            if kind != "text":
                made.set_colors(stroke=rgb(note["color"]))
            if kind == "highlight":
                made.set_opacity(0.5)
            made.set_info(content=words_of(note), title="paperbank")
            made.update()
        return document.tobytes(deflate=True)


def file_name(record: dict, paper: str) -> str:
    stem = Path(record.get("by_name") or "").stem or record.get("csl", {}).get("citation-key") or paper[:12]
    return re.sub(r"[^\w.,()-]+", "_", stem)[:120] + ".pdf"


class ZoteroExport:
    def __init__(self, store) -> None:
        self.store = store
        self.guard = threading.Lock()
        self.status = {"running": False, "phase": None, "done": 0, "total": 0, "summary": None, "error": None}
        self.zip: Path | None = None

    def state(self) -> dict:
        with self.guard:
            return dict(self.status)

    def set(self, **changes) -> None:
        with self.guard:
            self.status.update(changes)

    def start(self, papers: list[str], records, notes_for) -> dict:
        with self.guard:
            if self.status["running"]:
                raise Refusal("export_running", "no Zotero export running in this library", "wait for the one running to end")
            self.status = {"running": True, "phase": "writing", "done": 0, "total": len(papers), "summary": None, "error": None}
        threading.Thread(target=self.guarded, args=(papers, records, notes_for), daemon=True).start()
        return self.state()

    def guarded(self, papers, records, notes_for) -> None:
        try:
            target = Path(tempfile.mkdtemp(prefix="paperbank-zotero-export-")) / f"{FOLDER}.zip"
            summary = self.write(papers, records, notes_for, target)
            old, self.zip = self.zip, target
            if old and old.exists():
                old.unlink()
            self.set(running=False, phase="done", summary=summary)
        except Exception as error:
            self.set(running=False, phase="failed", error={"code": "export_failed", "missing": f"{type(error).__name__}: {error}"})

    def write(self, papers: list[str], records, notes_for, out: Path) -> dict:
        """Write the zip at `out`; `records(paper)` gives a paper's record.json, `notes_for()` opens notes.db."""
        try:
            import pymupdf  # noqa: F401
            marked = True
        except ImportError:
            marked = False
        notes = notes_for()
        ris = []
        summary = {"papers": 0, "marks": 0, "notes": 0, "marks_written": marked, "at": now()}
        try:
            with zipfile.ZipFile(out, "w", zipfile.ZIP_STORED) as bundle:
                for n, paper in enumerate(papers, start=1):
                    record = records(paper)
                    if not record or not record.get("csl"):
                        self.set(done=n)
                        continue
                    found = []
                    for listed in notes.search(paper=paper, limit=100_000):
                        found.append(notes.get(listed["id"]))
                    pdf = self.store.paper_dir(paper) / "paper.pdf"
                    name = file_name(record, paper)
                    data = annotate(pdf, found) if marked and found else pdf.read_bytes()
                    bundle.writestr(f"{FOLDER}/files/{paper[:12]}/{name}", data)
                    entry = to_ris(record["csl"]).rstrip("\n").splitlines()
                    end = entry.pop()
                    entry.append(f"L1  - files/{paper[:12]}/{name}")
                    for note in found:
                        if note["body"].strip() or note.get("messages") or note["kind"] in ("region", "note"):
                            entry.append(f"N1  - {note_html(note)}")
                            summary["notes"] += 1
                    entry.append(end)
                    ris.append("\n".join(entry))
                    summary["papers"] += 1
                    summary["marks"] += len(found)
                    self.set(done=n)
                bundle.writestr(f"{FOLDER}/paperbank.ris", "\n\n".join(ris) + "\n")
        finally:
            notes.close()
        summary["bytes"] = out.stat().st_size
        return summary


EXPORTS: dict[str, ZoteroExport] = {}


def export_for(store) -> ZoteroExport:
    key = str(store.root)
    if key not in EXPORTS:
        EXPORTS[key] = ZoteroExport(store)
    return EXPORTS[key]
