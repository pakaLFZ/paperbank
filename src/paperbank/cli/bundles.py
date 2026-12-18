"""paperbank export | import: papers whole, with their notes, from one library to another (transfer.py).

  export <id>... --out bundle.tar     the papers' folders, notes, replies, pictures and attached files
  import bundle.tar                   file the papers this library lacks and merge their notes; nothing is overwritten
"""

from __future__ import annotations

from pathlib import Path

from .. import index as index_mod
from .. import transfer
from ..identity import resolve_prefix
from ..notes import routes
from ..refusal import Refusal
from .library import open_store


def cmd_export(args) -> dict:
    cfg, store = open_store()
    conn = index_mod.connect(store.index_path, readonly=True)
    notes = routes.notes_for(store)
    try:
        ids = [r[0] for r in conn.execute("SELECT id FROM papers")]
        papers = [resolve_prefix(each, ids) for each in args.ids]
        data = transfer.export_bundle(store, notes, papers, routes.files_root(store))
    finally:
        conn.close()
        notes.close()
    out = Path(args.out).expanduser()
    out.write_bytes(data)
    return {"out": str(out), "papers": papers, "bytes": len(data), "next": f"paperbank import {out.name}  (in the other library)"}


def cmd_import(args) -> dict:
    cfg, store = open_store()
    bundle = Path(args.bundle).expanduser()
    if not bundle.is_file():
        raise Refusal("no_bundle", f"a bundle file at {bundle}", "paperbank export <id>... --out bundle.tar")
    notes = routes.notes_for(store)
    try:
        return transfer.import_bundle(store, notes, routes.files_root(store), bundle.read_bytes())
    finally:
        notes.close()


def add_parser(sub) -> None:
    s = sub.add_parser("export", help="papers whole, with their notes, into a bundle another library can import")
    s.add_argument("ids", nargs="+", help="library ids (or their first characters)")
    s.add_argument("--out", required=True, help="the bundle file to write (.tar)")
    s.set_defaults(run=cmd_export)

    s = sub.add_parser("import", help="file a bundle's papers this library lacks and merge their notes; nothing is overwritten")
    s.add_argument("bundle")
    s.set_defaults(run=cmd_import)
