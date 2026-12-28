"""A Zotero data folder read as values: every PDF attachment, with its parent item's metadata, its annotations and the item's notes. Zotero keeps zotero.sqlite locked while it runs, so the file (with its journal) is copied and the copy is read; Zotero's own files are never written.

Zotero's tables: https://github.com/zotero/zotero/blob/main/resource/schema/userdata.sql
"""

from __future__ import annotations

import json
import shutil
import sqlite3
import tempfile
from pathlib import Path

from ..refusal import Refusal

PDF = "application/pdf"
STORED = (0, 1)
LINKED_FILE = 2
FIX_FOLDER = "paperbank zotero import --from <Zotero's data directory: Zotero, Settings, Advanced, Files and Folders>"


def default_folder() -> Path:
    return Path.home() / "Zotero"


def copy_of(folder: Path) -> Path:
    database = folder / "zotero.sqlite"
    if not database.is_file():
        raise Refusal("no_zotero", f"a Zotero data directory holding zotero.sqlite (none in {folder})", FIX_FOLDER)
    scratch = Path(tempfile.mkdtemp(prefix="paperbank-zotero-"))
    for suffix in ("", "-journal", "-wal"):
        source = folder / f"zotero.sqlite{suffix}"
        if source.is_file():
            shutil.copyfile(source, scratch / source.name)
    return scratch / "zotero.sqlite"


def tables(conn: sqlite3.Connection) -> set[str]:
    names = set()
    for row in conn.execute("SELECT name FROM sqlite_master WHERE type = 'table'"):
        names.add(row[0])
    return names


def item_fields(conn, item_id: int, field_table: str) -> dict:
    fields = {}
    for name, value in conn.execute(
            f"SELECT f.fieldName, v.value FROM itemData d JOIN {field_table} f ON f.fieldID = d.fieldID"
            " JOIN itemDataValues v ON v.valueID = d.valueID WHERE d.itemID = ?", (item_id,)):
        fields[name] = value
    return fields


def item_creators(conn, item_id: int) -> list[dict]:
    creators = []
    for first, last, mode, role in conn.execute(
            "SELECT c.firstName, c.lastName, c.fieldMode, t.creatorType FROM itemCreators ic"
            " JOIN creators c ON c.creatorID = ic.creatorID JOIN creatorTypes t ON t.creatorTypeID = ic.creatorTypeID"
            " WHERE ic.itemID = ? ORDER BY ic.orderIndex", (item_id,)):
        if mode == 1 or not first:
            person = {"literal": last} if mode == 1 else {"family": last}
        else:
            person = {"family": last, "given": first}
        creators.append({**person, "role": role})
    return creators


def item_tags(conn, item_id: int) -> list[str]:
    tags = []
    for (name,) in conn.execute("SELECT t.name FROM itemTags it JOIN tags t ON t.tagID = it.tagID WHERE it.itemID = ?",
                                (item_id,)):
        tags.append(name)
    return tags


def child_notes(conn, parent_id: int, deleted: set[int]) -> list[dict]:
    notes = []
    for item_id, key, html in conn.execute(
            "SELECT i.itemID, i.key, n.note FROM itemNotes n JOIN items i ON i.itemID = n.itemID WHERE n.parentItemID = ?",
            (parent_id,)):
        if item_id not in deleted and (html or "").strip():
            notes.append({"key": key, "html": html})
    return notes


def annotations(conn, attachment_id: int, deleted: set[int]) -> list[dict]:
    found = []
    for row in conn.execute(
            "SELECT i.itemID, i.key, a.type, a.authorName, a.text, a.comment, a.color, a.pageLabel, a.position, a.isExternal"
            " FROM itemAnnotations a JOIN items i ON i.itemID = a.itemID WHERE a.parentItemID = ? ORDER BY a.sortIndex",
            (attachment_id,)):
        if row["itemID"] in deleted:
            continue
        try:
            position = json.loads(row["position"])
        except ValueError:
            position = {}
        found.append({
            "key": row["key"],
            "type": row["type"],
            "author": row["authorName"],
            "text": row["text"] or "",
            "comment": row["comment"] or "",
            "color": row["color"],
            "page_label": row["pageLabel"],
            "position": position,
            "external": bool(row["isExternal"]),
            "tags": item_tags(conn, row["itemID"]),
        })
    return found


def file_of(folder: Path, key: str, link_mode: int, path: str | None, linked_base: Path | None) -> tuple[Path | None, str | None]:
    """The attachment's file and None, or None and why it has none."""
    if not path:
        return None, "no file"
    if link_mode in STORED and path.startswith("storage:"):
        return folder / "storage" / key / path[len("storage:"):], None
    if link_mode == LINKED_FILE and path.startswith("attachments:"):
        if linked_base is None:
            return None, "linked file under Zotero's base directory (give --linked-base)"
        return linked_base / path[len("attachments:"):], None
    if link_mode == LINKED_FILE:
        return Path(path), None
    return None, "a link, not a file"


def read(folder: Path, linked_base: Path | None = None) -> dict:
    """{"attachments": [{key, library, file, name, item, added, annotations, notes}], "skipped": [{key, name, why}]}. An item's notes go with its first PDF only."""
    folder = Path(folder).expanduser()
    copy = copy_of(folder)
    conn = sqlite3.connect(copy)
    conn.row_factory = sqlite3.Row
    try:
        names = tables(conn)
        field_table = "fieldsCombined" if "fieldsCombined" in names else "fields"
        type_table = "itemTypesCombined" if "itemTypesCombined" in names else "itemTypes"
        deleted = set()
        for (item_id,) in conn.execute("SELECT itemID FROM deletedItems"):
            deleted.add(item_id)
        attachments = []
        skipped = []
        noted = set()
        rows = conn.execute(
            "SELECT i.itemID, i.key, i.libraryID, i.dateAdded, a.parentItemID, a.linkMode, a.path FROM itemAttachments a"
            " JOIN items i ON i.itemID = a.itemID WHERE a.contentType = ? ORDER BY i.itemID", (PDF,)).fetchall()
        for row in rows:
            if row["itemID"] in deleted or row["parentItemID"] in deleted:
                continue
            file, why = file_of(folder, row["key"], row["linkMode"], row["path"], linked_base)
            name = Path(row["path"] or row["key"]).name.split(":", 1)[-1]
            if file is not None and not file.is_file():
                file, why = None, "file not found"
            if file is None:
                skipped.append({"key": row["key"], "name": name, "why": why})
                continue
            parent = row["parentItemID"]
            item = None
            notes = child_notes(conn, row["itemID"], deleted)
            if parent is not None:
                (type_name,) = conn.execute(
                    f"SELECT t.typeName FROM items i JOIN {type_table} t ON t.itemTypeID = i.itemTypeID WHERE i.itemID = ?",
                    (parent,)).fetchone()
                item = {"type": type_name, "fields": item_fields(conn, parent, field_table),
                        "creators": item_creators(conn, parent), "tags": item_tags(conn, parent)}
                if parent not in noted:
                    noted.add(parent)
                    notes = child_notes(conn, parent, deleted) + notes
            attachments.append({
                "key": row["key"],
                "library": row["libraryID"],
                "file": file,
                "name": file.name,
                "item": item,
                "added": row["dateAdded"],
                "annotations": annotations(conn, row["itemID"], deleted),
                "notes": notes,
            })
        return {"attachments": attachments, "skipped": skipped}
    finally:
        conn.close()
        shutil.rmtree(copy.parent, ignore_errors=True)
