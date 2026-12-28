"""paperbank zotero import | export: a Zotero library into this one, and this one into a zip Zotero imports (zotero/).

  zotero import [--from DIR] [--linked-base DIR]   Zotero's PDFs filed here, with their annotations and notes
  zotero export --out FILE.zip [<id>...]           papers (all by default) with their marks and notes, for Zotero
"""

from __future__ import annotations

from pathlib import Path

from .. import index as index_mod
from ..identity import resolve_prefix
from ..notes import routes
from ..refusal import Refusal
from ..store import read_json
from ..zotero import library
from ..zotero.export import ZoteroExport
from ..zotero.importer import ZoteroImport
from .library import open_store


def cmd_import(args) -> dict:
    cfg, store = open_store()

    def reference_for(paper: str) -> str:
        conn = index_mod.connect(store.index_path, readonly=True)
        try:
            return routes.reference_text(conn, paper)
        finally:
            conn.close()

    folder = Path(args.source).expanduser() if args.source else library.default_folder()
    linked = Path(args.linked_base).expanduser() if args.linked_base else None
    return ZoteroImport(store).run(folder, lambda: routes.notes_for(store), reference_for, linked)


def cmd_export(args) -> dict:
    cfg, store = open_store()
    papers = store.library_ids()
    if args.ids:
        papers = [resolve_prefix(each, papers) for each in args.ids]
    out = Path(args.out).expanduser()
    summary = ZoteroExport(store).write(papers, lambda p: read_json(store.paper_dir(p) / "record.json"),
                                        lambda: routes.notes_for(store), out)
    return {**summary, "out": str(out), "next": "unzip it, then in Zotero: File, Import..., paperbank.ris, Copy files to the Zotero storage folder"}


def cmd_zotero(args) -> dict:
    if args.action == "import":
        return cmd_import(args)
    if not args.out:
        raise Refusal("no_out", "--out, the zip to write", "paperbank zotero export --out paperbank-for-zotero.zip")
    return cmd_export(args)


def add_parser(sub) -> None:
    s = sub.add_parser("zotero", help="import | export: a Zotero library's PDFs, marks and notes into this library (Zotero is only read), or this library's papers, marks and notes into a zip Zotero imports (File, Import..., paperbank.ris)")
    s.add_argument("action", choices=["import", "export"])
    s.add_argument("ids", nargs="*", help="export: library ids (or their first characters); all papers when none")
    s.add_argument("--from", dest="source", help="import: Zotero's data directory (default ~/Zotero)")
    s.add_argument("--linked-base", help="import: Zotero's base directory for linked files, when it has one")
    s.add_argument("--out", help="export: the zip to write")
    s.set_defaults(run=cmd_zotero)
