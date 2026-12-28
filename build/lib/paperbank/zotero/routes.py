"""The Settings page's Zotero section over HTTP.

  GET  /api/zotero                {default_folder, default_found, import, export}: each job's {running, phase, done, total, summary, error}
  POST /api/zotero/import         {folder?}: import the Zotero library in that folder on this server's machine (default ~/Zotero)
  POST /api/zotero/export         write every paper of this library, with its marks and notes, into a zip for Zotero
  GET  /api/zotero/export.zip     the zip the last export wrote
"""

from __future__ import annotations

import shutil
from pathlib import Path

from .. import index as index_mod
from ..refusal import Refusal
from ..store import read_json
from . import library
from .export import FOLDER, export_for
from .importer import import_for


def route(handler, method: str, path: str, body: dict, store, notes_for, reference_text) -> bool:
    def reference_for(paper: str) -> str:
        conn = index_mod.connect(store.index_path, readonly=True)
        try:
            return reference_text(conn, paper)
        finally:
            conn.close()

    def records(paper: str) -> dict | None:
        return read_json(store.paper_dir(paper) / "record.json")

    if method == "GET" and path == "/api/zotero":
        folder = library.default_folder()
        handler.json({"default_folder": str(folder), "default_found": (folder / "zotero.sqlite").is_file(),
                      "import": import_for(store).state(), "export": export_for(store).state()})
        return True
    if method == "POST" and path == "/api/zotero/import":
        folder = Path(str(body.get("folder") or library.default_folder())).expanduser()
        handler.json(import_for(store).start(folder, lambda: notes_for(store), reference_for))
        return True
    if method == "POST" and path == "/api/zotero/export":
        handler.json(export_for(store).start(store.library_ids(), records, lambda: notes_for(store)))
        return True
    if method == "GET" and path == "/api/zotero/export.zip":
        made = export_for(store).zip
        if not made or not made.is_file():
            raise Refusal("no_export", "a finished Zotero export", "POST /api/zotero/export, then wait until it is done")
        handler.send_response(200)
        handler.cors()
        handler.send_header("Content-Type", "application/zip")
        handler.send_header("Content-Length", str(made.stat().st_size))
        handler.send_header("Content-Disposition", f'attachment; filename="{FOLDER}.zip"')
        handler.send_header("Cache-Control", "no-store")
        handler.end_headers()
        with made.open("rb") as source:
            shutil.copyfileobj(source, handler.wfile, 2**20)
        return True
    return False
