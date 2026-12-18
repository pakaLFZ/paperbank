"""The data root on disk. Files are the truth; index.db is rebuilt from them.

  inbox/                          uploads: <sha256>.pdf + <sha256>.json; dotfiles are in flight
  library/<aa>/<sha256>/          paper.pdf pages.txt record.json crossref.json analysis.json tags.json events.jsonl
  review/<sha256>/                same files plus reason.json
  by-name/                        symlinks FirstAuthor_Year_Journal_Short-title_<sha8>.pdf
  policy/policy.json              the active policy
  log/                            ingest.jsonl analyse.jsonl reads/
  requests/<batch>.json           papers wanted in the library (paperbank request)
  openalex/                       runs/<UTC time>-<action>.json, works.json (every OpenAlex work found, by id)
  index.db, vectors/
"""

from __future__ import annotations

import json
import os
import shutil
import time
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path

from . import policy as policy_mod
from .portable import link_file, lock, unlock
from .refusal import Refusal

SUBDIRS = ("inbox", "library", "review", "by-name", "policy", "log", "log/reads", "vectors")


def now() -> str:
    return datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds")


def write_json(path: Path, data: object) -> None:
    tmp = path.with_name(f".{path.name}.tmp")
    tmp.write_text(json.dumps(data, indent=1, sort_keys=True, ensure_ascii=False) + "\n", encoding="utf-8")
    os.replace(tmp, path)


def read_json(path: Path, default=None):
    return json.loads(path.read_text(encoding="utf-8")) if path.is_file() else default


def append_jsonl(path: Path, record: dict) -> None:
    with path.open("a", encoding="utf-8") as fh:
        fh.write(json.dumps(record, sort_keys=True, ensure_ascii=False) + "\n")


class Store:
    def __init__(self, root: str | Path) -> None:
        self.root = Path(root)

    def check(self) -> "Store":
        missing = [d for d in SUBDIRS if not (self.root / d).is_dir()]
        if missing:
            raise Refusal("store_missing", f"data root {self.root} with folders {missing}",
                          f"paperbank init --root {self.root}")
        return self

    def init(self) -> list[str]:
        made = []
        for d in SUBDIRS:
            path = self.root / d
            if not path.is_dir():
                path.mkdir(parents=True)
                made.append(d)
        if not self.policy_path.is_file():
            write_json(self.policy_path, policy_mod.DEFAULT_POLICY)
            made.append("policy/policy.json")
        return made

    @property
    def policy_path(self) -> Path:
        return self.root / "policy" / "policy.json"

    def policy(self) -> dict:
        return policy_mod.check(read_json(self.policy_path, policy_mod.DEFAULT_POLICY))

    @property
    def inbox(self) -> Path:
        return self.root / "inbox"

    @property
    def index_path(self) -> Path:
        return self.root / "index.db"

    def paper_dir(self, paper: str) -> Path:
        return self.root / "library" / paper[:2] / paper

    def review_dir(self, paper: str) -> Path:
        return self.root / "review" / paper

    def library_ids(self) -> list[str]:
        base = self.root / "library"
        return sorted(p.name for p in base.glob("??/*") if p.is_dir() and not p.name.startswith("."))

    def review_ids(self) -> list[str]:
        return sorted(p.name for p in (self.root / "review").iterdir() if p.is_dir() and not p.name.startswith("."))

    def locate(self, paper: str) -> Path | None:
        for path in (self.paper_dir(paper), self.review_dir(paper)):
            if path.is_dir():
                return path
        return None

    def event(self, folder: Path, action: str, **fields) -> None:
        append_jsonl(folder / "events.jsonl", {"at": now(), "action": action, **fields})

    def log(self, name: str, record: dict) -> None:
        append_jsonl(self.root / "log" / f"{name}.jsonl", {"at": now(), **record})

    @contextmanager
    def lock(self, wait_s: float = 600):
        path = self.root / ".lock"
        with path.open("w", encoding="utf-8") as fh:
            deadline = time.monotonic() + wait_s
            while True:
                try:
                    lock(fh, blocking=False)
                    break
                except BlockingIOError:
                    if time.monotonic() > deadline:
                        raise Refusal("store_busy", "the data root's write lock (another writer holds it)",
                                      "wait for the running ingest/analyse to finish, then retry") from None
                    time.sleep(1)
            try:
                yield
            finally:
                unlock(fh)

    def commit_folder(self, staging: Path, final: Path) -> None:
        final.parent.mkdir(parents=True, exist_ok=True)
        if final.exists():
            raise Refusal("exists", f"no existing folder at {final}", "paperbank doctor")
        os.replace(staging, final)

    def remove_folder(self, folder: Path) -> None:
        shutil.rmtree(folder)

    def staging(self, paper: str) -> Path:
        path = self.root / "library" / f".staging-{paper}"
        if path.exists():
            shutil.rmtree(path)
        path.mkdir(parents=True)
        return path

    def link_by_name(self, name: str, paper: str) -> None:
        link = self.root / "by-name" / name
        target = os.path.relpath(self.paper_dir(paper) / "paper.pdf", link.parent)
        if link.is_symlink() or link.exists():
            link.unlink()
        link_file(Path(target), link)

    def unlink_by_name(self, paper: str) -> None:
        for link in (self.root / "by-name").glob(f"*_{paper[:8]}.pdf"):
            if link.is_symlink() or link.is_file():
                link.unlink()
