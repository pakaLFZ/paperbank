"""The few things POSIX and Windows do differently, in one place, so paperbank runs a library on either.

  lock / unlock      an exclusive lock on an open file (fcntl.flock; msvcrt.locking on Windows)
  detached()         Popen arguments for a child that outlives its parent's terminal (a new session; a new process
                     group without a console on Windows)
  kill_group(pid)    end a detached child and everything it started
  link_file(t, l)    a by-name link to a paper's PDF: a symlink, else (Windows without the symlink right) a hard link
  lower_priority()   run this process at low priority (os.nice; nothing where there is none)
  utf8_env(env)      the environment for a Python child that talks to its parent through pipes: UTF-8 both ways
                     (Windows would use its ANSI code page, cp1252, and fail on the first letter outside it)
"""

from __future__ import annotations

import os
import signal
import subprocess
from pathlib import Path

WINDOWS = os.name == "nt"

if WINDOWS:
    import msvcrt
else:
    import fcntl


def lock(fh, blocking: bool = True) -> None:
    """Take the exclusive lock on `fh`; BlockingIOError when `blocking` is False and another process holds it."""
    if not WINDOWS:
        fcntl.flock(fh, fcntl.LOCK_EX | (0 if blocking else fcntl.LOCK_NB))
        return
    fh.seek(0)
    while True:
        try:
            msvcrt.locking(fh.fileno(), msvcrt.LK_NBLCK, 1)
            return
        except OSError:
            if not blocking:
                raise BlockingIOError("locked") from None
            import time
            time.sleep(0.2)


def unlock(fh) -> None:
    if not WINDOWS:
        fcntl.flock(fh, fcntl.LOCK_UN)
        return
    fh.seek(0)
    try:
        msvcrt.locking(fh.fileno(), msvcrt.LK_UNLCK, 1)
    except OSError:
        pass


def detached() -> dict:
    if WINDOWS:
        return {"creationflags": subprocess.CREATE_NEW_PROCESS_GROUP | subprocess.CREATE_NO_WINDOW}
    return {"start_new_session": True}


def kill_group(pid: int) -> None:
    try:
        if WINDOWS:
            subprocess.run(["taskkill", "/F", "/T", "/PID", str(pid)], capture_output=True)
        else:
            os.killpg(pid, signal.SIGKILL)
    except ProcessLookupError:
        pass


def link_file(target: Path, link: Path) -> None:
    """Point `link` at `target` (a path relative to the link's folder, as a symlink takes it)."""
    try:
        link.symlink_to(target)
    except OSError:
        if not WINDOWS:
            raise
        os.link(link.parent / target, link)


def utf8_env(env: dict | None = None) -> dict:
    return {**(os.environ if env is None else env), "PYTHONUTF8": "1", "PYTHONIOENCODING": "utf-8"}


def lower_priority() -> None:
    if hasattr(os, "nice"):
        os.nice(10)
