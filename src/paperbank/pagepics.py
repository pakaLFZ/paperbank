"""Page pictures for the reader: each page of a paper drawn once as a JPEG and kept under
<root>/cache/pages/<aa>/<sha256>/<page>.jpg. A paper's bytes never change, so its pictures never do.

One child process (pagepics_child, low priority) draws them in order of urgency: a page the reader is waiting for,
then the other pages of a paper being read, then page 1 of every library paper (`sweep`), so any paper opens on a
picture already made. pymupdf is not thread-safe and holds the GIL while it draws; the child keeps both away from
the server's request threads.
"""

from __future__ import annotations

import importlib.util
import itertools
import json
import os
import subprocess
import sys
import threading
from pathlib import Path
from queue import PriorityQueue

from .refusal import Refusal
from .portable import utf8_env

NOW, PAPER, LIBRARY = 0, 1, 2
WAIT_S = 30.0


class PagePictures:
    def __init__(self, root: Path, pdf_of) -> None:
        self.folder = root / "cache" / "pages"
        self.pdf_of = pdf_of
        self.queue: PriorityQueue = PriorityQueue()
        self.order = itertools.count()
        self.waiting: dict[Path, list[threading.Event]] = {}
        self.queued_papers: set[str] = set()
        self.lock = threading.Lock()
        self.worker: threading.Thread | None = None

    @staticmethod
    def available() -> bool:
        return importlib.util.find_spec("pymupdf") is not None

    def path(self, paper: str, page: int) -> Path:
        return self.folder / paper[:2] / paper / f"{page}.jpg"

    def get(self, paper: str, page: int, pages: int | None) -> Path:
        """The picture of one page, drawn now if it is not yet made; the paper's other pages are queued behind it."""
        target = self.path(paper, page)
        if target.is_file():
            self.queue_paper(paper, pages)
            return target
        if not self.available():
            raise Refusal("missing_extra", "pymupdf, which draws the reader's page pictures", "pip install 'paperbank[pymupdf]'")
        done = self.ask(paper, page, NOW)
        self.queue_paper(paper, pages)
        done.wait(WAIT_S)
        if not target.is_file():
            raise Refusal("no_picture", f"a picture of page {page} of {paper[:12]}", f"GET /pdf/{paper[:12]} and draw it in the browser")
        return target

    def queue_paper(self, paper: str, pages: int | None) -> None:
        with self.lock:
            if paper in self.queued_papers or not pages:
                return
            self.queued_papers.add(paper)
        for page in range(1, pages + 1):
            if not self.path(paper, page).is_file():
                self.ask(paper, page, PAPER)

    def sweep(self, papers: list[str]) -> None:
        """Start the child, and queue page 1 of every paper whose picture is not yet made, behind all other work."""
        if not self.available():
            return
        with self.lock:
            if self.worker is None:
                self.worker = threading.Thread(target=self.run, name="page-pictures", daemon=True)
                self.worker.start()
        for paper in papers:
            if not self.path(paper, 1).is_file():
                self.ask(paper, 1, LIBRARY)

    def ask(self, paper: str, page: int, urgency: int) -> threading.Event:
        done = threading.Event()
        with self.lock:
            self.waiting.setdefault(self.path(paper, page), []).append(done)
            if self.worker is None:
                self.worker = threading.Thread(target=self.run, name="page-pictures", daemon=True)
                self.worker.start()
        self.queue.put((urgency, next(self.order), paper, page))
        return done

    @staticmethod
    def spawn() -> subprocess.Popen:
        """The child imports this same copy of paperbank, wherever it was imported from."""
        package_parent = str(Path(__file__).resolve().parent.parent)
        env = {**os.environ, "PYTHONPATH": os.pathsep.join(filter(None, [package_parent, os.environ.get("PYTHONPATH")]))}
        return subprocess.Popen([sys.executable, "-m", "paperbank.pagepics_child"], stdin=subprocess.PIPE, env=utf8_env(env),
                                stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, encoding="utf-8", bufsize=1)

    def run(self) -> None:
        child = self.spawn()
        while True:
            _, _, paper, page = self.queue.get()
            target = self.path(paper, page)
            if not target.is_file():
                pdf = self.pdf_of(paper)
                if child is None or child.poll() is not None:
                    child = self.spawn()
                try:
                    child.stdin.write(json.dumps({"pdf": str(pdf), "page": page, "out": str(target)}) + "\n")
                    child.stdin.flush()
                    child.stdout.readline()
                except (BrokenPipeError, OSError):
                    child = None
            with self.lock:
                events = self.waiting.pop(target, [])
            for done in events:
                done.set()
