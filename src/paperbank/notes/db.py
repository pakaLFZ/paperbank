"""notes.db: the reader's notes, their threads, the reading position of each paper, and an event log for agents.

Unlike index.db this file is the truth, not a view: back it up (paperbank backup copies it). A deleted note is
kept with `deleted` set and can be restored; nothing is removed.

  notes      one row per mark on a page (shape.py), its Markdown comment and tags
  messages   replies under a note, from the reader or an agent
  reading    the last page read and when, per paper
  titles     the title the reader gave a paper (rename); the paper's record.json keeps the registry's
  pins       the papers the reader pinned, and when
  folders    the topic folders a person or an agent made, numbered; a number is kept through a rename (filing.py)
  filed      the folder each filed paper is in
  links      a person's or an agent's word on a pair of papers: joined by hand, labelled, or a found link hidden (links.py)
  places     where a paper was put by hand on the Links map
  settings   the reader's choices on the Settings page, one value per key (cite_style)
  events     every write, in order, so `paperbank notes watch` can follow them (and each invitation, kind "invite"); kind "library", of no note:
             a paper was filed, changed, removed, renamed or pinned
  viewing    one row: the paper and page open in the reader and the words selected there (attention.py)
  invitations  an agent's request that the reader look at a page or a sentence, and the reader's answer (attention.py)
  notes_fts  the note's quote, comment, replies, tags and its paper's reference, for search
"""

from __future__ import annotations

import json
import secrets
import sqlite3
from pathlib import Path

from ..refusal import Refusal
from ..store import now
from . import shape

SCHEMA = """
CREATE TABLE IF NOT EXISTS notes (
  id TEXT PRIMARY KEY, paper TEXT NOT NULL, page INTEGER NOT NULL, kind TEXT NOT NULL, color TEXT NOT NULL,
  anchor TEXT NOT NULL, quote TEXT NOT NULL DEFAULT '', body TEXT NOT NULL DEFAULT '', tags TEXT NOT NULL DEFAULT '[]',
  author TEXT NOT NULL, created TEXT NOT NULL, updated TEXT NOT NULL, deleted TEXT, shot INTEGER NOT NULL DEFAULT 0,
  reference TEXT NOT NULL DEFAULT '');
CREATE INDEX IF NOT EXISTS notes_paper ON notes(paper, page);
CREATE INDEX IF NOT EXISTS notes_updated ON notes(updated);
CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY, note TEXT NOT NULL, author TEXT NOT NULL, body TEXT NOT NULL, at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS messages_note ON messages(note, at);
CREATE TABLE IF NOT EXISTS reading (paper TEXT PRIMARY KEY, page INTEGER NOT NULL, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS titles (paper TEXT PRIMARY KEY, title TEXT NOT NULL, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS pins (paper TEXT PRIMARY KEY, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS folders (number INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT NOT NULL UNIQUE, path TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS filed (paper TEXT PRIMARY KEY, folder TEXT NOT NULL, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS links (citing TEXT NOT NULL, cited TEXT NOT NULL, shown INTEGER NOT NULL, label TEXT NOT NULL,
  author TEXT NOT NULL, at TEXT NOT NULL, PRIMARY KEY (citing, cited));
CREATE TABLE IF NOT EXISTS places (paper TEXT PRIMARY KEY, x REAL NOT NULL, y REAL NOT NULL);
CREATE TABLE IF NOT EXISTS viewing (id INTEGER PRIMARY KEY CHECK (id = 1), paper TEXT, page INTEGER, selection TEXT,
  at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS invitations (
  id TEXT PRIMARY KEY, paper TEXT NOT NULL, page INTEGER NOT NULL, rects TEXT NOT NULL, quote TEXT NOT NULL,
  text TEXT NOT NULL, author TEXT NOT NULL, created TEXT NOT NULL, status TEXT NOT NULL, answered TEXT);
CREATE TABLE IF NOT EXISTS events (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, kind TEXT NOT NULL, note TEXT NOT NULL,
  message TEXT, author TEXT NOT NULL);
CREATE VIRTUAL TABLE IF NOT EXISTS notes_fts USING fts5(id UNINDEXED, quote, body, replies, tags, reference,
  tokenize='porter unicode61');
"""
READER = "user"


def new_id() -> str:
    return secrets.token_hex(6)


class Notes:
    def __init__(self, folder: Path) -> None:
        self.folder = Path(folder)
        self.folder.mkdir(parents=True, exist_ok=True)
        (self.folder / "shots").mkdir(exist_ok=True)
        self.conn = sqlite3.connect(self.folder / "notes.db", timeout=30, check_same_thread=False)
        self.conn.row_factory = sqlite3.Row
        self.conn.execute("PRAGMA journal_mode=WAL")
        self.conn.executescript(SCHEMA)

    def close(self) -> None:
        self.conn.close()

    def shot_path(self, note_id: str) -> Path:
        return self.folder / "shots" / f"{note_id}.png"

    def _event(self, kind: str, note: str, author: str, message: str | None = None) -> None:
        self.conn.execute("INSERT INTO events(at, kind, note, message, author) VALUES (?, ?, ?, ?, ?)",
                          (now(), kind, note, message, author))

    def library_changed(self) -> None:
        with self.conn:
            self._event("library", "", "paperbank")

    def _reindex(self, note_id: str) -> None:
        row = self.conn.execute("SELECT * FROM notes WHERE id = ?", (note_id,)).fetchone()
        replies = []
        for message in self.conn.execute("SELECT body FROM messages WHERE note = ? ORDER BY at", (note_id,)):
            replies.append(message["body"])
        self.conn.execute("DELETE FROM notes_fts WHERE id = ?", (note_id,))
        self.conn.execute("INSERT INTO notes_fts(id, quote, body, replies, tags, reference) VALUES (?, ?, ?, ?, ?, ?)",
                          (note_id, row["quote"], row["body"], "\n".join(replies), " ".join(json.loads(row["tags"])),
                           row["reference"]))

    def _row(self, note_id: str) -> sqlite3.Row:
        found = self.conn.execute("SELECT * FROM notes WHERE id LIKE ? || '%'", (note_id,)).fetchall()
        if len(found) != 1:
            raise Refusal("unknown_note" if not found else "ambiguous_note", f"one note whose id starts with {note_id}",
                          "paperbank notes search '<words>'  (ids are listed there)")
        return found[0]

    def create(self, data: dict, author: str, reference: str, shot: bytes | None = None) -> dict:
        note = shape.check_new(data)
        note_id = shape.given_id(data.get("id")) or new_id()
        if self.conn.execute("SELECT 1 FROM notes WHERE id = ?", (note_id,)).fetchone():
            return self.get(note_id)
        stamp = now()
        with self.conn:
            self.conn.execute(
                "INSERT INTO notes(id, paper, page, kind, color, anchor, quote, body, tags, author, created, updated,"
                " shot, reference) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (note_id, note["paper"], note["page"], note["kind"], note["color"], json.dumps(note["anchor"]),
                 note["quote"], note["body"], json.dumps(note["tags"]), author, stamp, stamp, int(shot is not None),
                 reference))
            if shot is not None:
                self.shot_path(note_id).write_bytes(shot)
            self._reindex(note_id)
            self._event("note", note_id, author)
        return self.get(note_id)

    def set_shot(self, note_id: str, shot: bytes) -> dict:
        row = self._row(note_id)
        with self.conn:
            self.shot_path(row["id"]).write_bytes(shot)
            self.conn.execute("UPDATE notes SET shot = 1 WHERE id = ?", (row["id"],))
        return self.get(row["id"])

    def update(self, note_id: str, data: dict, author: str) -> dict:
        row = self._row(note_id)
        changes = shape.check_changes(row["kind"], data)
        if not changes:
            return self.get(row["id"])
        sets = []
        values = []
        for key, value in changes.items():
            sets.append(f"{key} = ?")
            values.append(json.dumps(value) if key in ("anchor", "tags") else value)
        with self.conn:
            self.conn.execute(f"UPDATE notes SET {', '.join(sets)}, updated = ? WHERE id = ?",
                              (*values, now(), row["id"]))
            self._reindex(row["id"])
            if "body" in changes and changes["body"] != row["body"]:
                self._event("edit", row["id"], author)
        return self.get(row["id"])

    def delete(self, note_id: str, author: str, restore: bool = False) -> dict:
        row = self._row(note_id)
        with self.conn:
            self.conn.execute("UPDATE notes SET deleted = ?, updated = ? WHERE id = ?",
                              (None if restore else now(), now(), row["id"]))
            self._event("restore" if restore else "delete", row["id"], author)
        return self.get(row["id"])

    def reply(self, note_id: str, body: str, author: str) -> dict:
        row = self._row(note_id)
        if not body.strip():
            raise Refusal("empty_reply", "the reply's text", f"paperbank notes reply {row['id']} 'text'")
        message_id = new_id()
        stamp = now()
        with self.conn:
            self.conn.execute("INSERT INTO messages(id, note, author, body, at) VALUES (?, ?, ?, ?, ?)",
                              (message_id, row["id"], author, body, stamp))
            self.conn.execute("UPDATE notes SET updated = ? WHERE id = ?", (stamp, row["id"]))
            self._reindex(row["id"])
            self._event("message", row["id"], author, message_id)
        return self.get(row["id"])

    def unreply(self, note_id: str, message_id: str, author: str) -> dict:
        row = self._row(note_id)
        with self.conn:
            gone = self.conn.execute("DELETE FROM messages WHERE id = ? AND note = ? AND author = ?",
                                     (message_id, row["id"], author)).rowcount
            if not gone:
                raise Refusal("unknown_message", f"a message {message_id} by {author} under note {row['id']}",
                              f"paperbank notes show {row['id']}")
            self._reindex(row["id"])
        return self.get(row["id"])

    def get(self, note_id: str) -> dict:
        row = self._row(note_id)
        note = as_dict(row)
        note["messages"] = []
        for message in self.conn.execute("SELECT * FROM messages WHERE note = ? ORDER BY at", (row["id"],)):
            note["messages"].append(dict(message))
        return note

    def search(self, text: str = "", paper: str | None = None, color: str | None = None, kind: str | None = None,
               tag: str | None = None, deleted: bool = False, commented: bool = False, limit: int = 200,
               offset: int = 0) -> list[dict]:
        where = ["n.deleted IS NOT NULL" if deleted else "n.deleted IS NULL"]
        params: list = []
        for column, value in (("n.paper", paper), ("n.color", color), ("n.kind", kind)):
            if value:
                where.append(f"{column} = ?")
                params.append(value)
        if tag:
            where.append("EXISTS (SELECT 1 FROM json_each(n.tags) WHERE value = ?)")
            params.append(tag)
        if commented:
            where.append("(n.body != '' OR EXISTS (SELECT 1 FROM messages m WHERE m.note = n.id))")
        match = shape.search_terms(text)
        if match:
            sql = ("SELECT n.*, snippet(notes_fts, -1, '[', ']', ' … ', 18) AS snippet FROM notes_fts f "
                   f"JOIN notes n ON n.id = f.id WHERE notes_fts MATCH ? AND {' AND '.join(where)} "
                   "ORDER BY bm25(notes_fts, 0, 2.0, 3.0, 1.5, 2.0, 1.0), n.updated DESC LIMIT ? OFFSET ?")
            rows = self.conn.execute(sql, (match, *params, limit, offset)).fetchall()
        else:
            sql = (f"SELECT n.*, NULL AS snippet FROM notes n WHERE {' AND '.join(where)} "
                   "ORDER BY " + ("n.page, n.created" if paper else "n.updated DESC") + " LIMIT ? OFFSET ?")
            rows = self.conn.execute(sql, (*params, limit, offset)).fetchall()
        replies = self._reply_counts([r["id"] for r in rows])
        found = []
        for row in rows:
            note = as_dict(row)
            note["snippet"] = row["snippet"]
            note["replies"] = replies.get(row["id"], 0)
            found.append(note)
        return found

    def _reply_counts(self, ids: list[str]) -> dict[str, int]:
        if not ids:
            return {}
        marks = ",".join("?" * len(ids))
        rows = self.conn.execute(f"SELECT note, COUNT(*) AS n FROM messages WHERE note IN ({marks}) GROUP BY note",
                                 ids).fetchall()
        return {r["note"]: r["n"] for r in rows}

    def tags(self) -> list[str]:
        rows = self.conn.execute("SELECT DISTINCT value FROM notes, json_each(notes.tags) WHERE deleted IS NULL "
                                 "ORDER BY value").fetchall()
        return [r[0] for r in rows]

    def colors(self) -> list[str]:
        rows = self.conn.execute("SELECT color, MAX(updated) AS last FROM notes WHERE deleted IS NULL "
                                 "GROUP BY color ORDER BY last DESC").fetchall()
        return [r["color"] for r in rows]

    def papers_with_notes(self) -> dict[str, str]:
        rows = self.conn.execute("SELECT paper, MAX(updated) AS last FROM notes WHERE deleted IS NULL GROUP BY paper")
        return {r["paper"]: r["last"] for r in rows}

    def mark_read(self, paper: str, page: int) -> None:
        with self.conn:
            self.conn.execute("INSERT INTO reading(paper, page, at) VALUES (?, ?, ?) ON CONFLICT(paper) "
                              "DO UPDATE SET page = excluded.page, at = excluded.at", (paper, page, now()))

    def reading(self) -> dict[str, dict]:
        out = {}
        for row in self.conn.execute("SELECT * FROM reading"):
            out[row["paper"]] = {"page": row["page"], "at": row["at"]}
        return out

    def rename(self, paper: str, title: str) -> None:
        """Show the paper under `title` in the reader; an empty title brings back the registry's."""
        with self.conn:
            if title.strip():
                self.conn.execute("INSERT INTO titles(paper, title, at) VALUES (?, ?, ?) ON CONFLICT(paper) "
                                  "DO UPDATE SET title = excluded.title, at = excluded.at", (paper, title.strip(), now()))
            else:
                self.conn.execute("DELETE FROM titles WHERE paper = ?", (paper,))
            self._event("library", "", "paperbank")

    def titles(self) -> dict[str, str]:
        out = {}
        for row in self.conn.execute("SELECT paper, title FROM titles"):
            out[row["paper"]] = row["title"]
        return out

    def pin(self, paper: str, pinned: bool) -> None:
        with self.conn:
            if pinned:
                self.conn.execute("INSERT INTO pins(paper, at) VALUES (?, ?) ON CONFLICT(paper) DO NOTHING", (paper, now()))
            else:
                self.conn.execute("DELETE FROM pins WHERE paper = ?", (paper,))
            self._event("library", "", "paperbank")

    def pins(self) -> dict[str, str]:
        out = {}
        for row in self.conn.execute("SELECT paper, at FROM pins"):
            out[row["paper"]] = row["at"]
        return out

    def setting(self, key: str, default: str) -> str:
        row = self.conn.execute("SELECT value FROM settings WHERE key = ?", (key,)).fetchone()
        return row["value"] if row else default

    def set_setting(self, key: str, value: str) -> None:
        with self.conn:
            self.conn.execute("INSERT INTO settings(key, value, at) VALUES (?, ?, ?) ON CONFLICT(key) "
                              "DO UPDATE SET value = excluded.value, at = excluded.at", (key, value, now()))

    def delete_paper_notes(self, paper: str, author: str) -> int:
        """Mark every live note of a paper deleted (each can still be restored); returns how many."""
        stamp = now()
        with self.conn:
            ids = []
            for row in self.conn.execute("SELECT id FROM notes WHERE paper = ? AND deleted IS NULL", (paper,)):
                ids.append(row["id"])
            for note_id in ids:
                self.conn.execute("UPDATE notes SET deleted = ?, updated = ? WHERE id = ?", (stamp, stamp, note_id))
                self._event("delete", note_id, author)
        return len(ids)

    def events(self, after: int = 0, limit: int = 500) -> list[dict]:
        rows = self.conn.execute("SELECT * FROM events WHERE seq > ? ORDER BY seq LIMIT ?", (after, limit)).fetchall()
        return [dict(r) for r in rows]

    def last_seq(self) -> int:
        return self.conn.execute("SELECT COALESCE(MAX(seq), 0) FROM events").fetchone()[0]


def as_dict(row: sqlite3.Row) -> dict:
    note = {}
    for key in ("id", "paper", "page", "kind", "color", "quote", "body", "author", "created", "updated", "deleted",
                "reference"):
        note[key] = row[key]
    note["anchor"] = json.loads(row["anchor"])
    note["tags"] = json.loads(row["tags"])
    note["shot"] = bool(row["shot"])
    return note
