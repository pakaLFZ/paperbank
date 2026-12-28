"""This user's processes with their arguments, environment and folder, read from /proc, or from the kernel on a Mac."""

from __future__ import annotations

import ctypes
import os
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Callable

CTL_KERN, KERN_PROCARGS2 = 1, 49


@dataclass
class Process:
    pid: int
    parent: int
    argv: list[str]
    env: dict[str, str]
    cwd: str | None


def pairs(words: list[bytes]) -> dict[str, str]:
    env = {}
    for word in words:
        name, equals, value = os.fsdecode(word).partition("=")
        if equals:
            env[name] = value
    return env


def of_linux(pid: int, wanted: Callable) -> Process | None:
    folder = Path("/proc") / str(pid)
    argv = [os.fsdecode(word) for word in (folder / "cmdline").read_bytes().split(b"\0")[:-1]]
    if not wanted(argv):
        return None
    parent = int((folder / "stat").read_text().rpartition(")")[2].split()[1])
    return Process(pid, parent, argv, pairs((folder / "environ").read_bytes().split(b"\0")), os.readlink(folder / "cwd"))


def of_mac(pid: int, parent: int, wanted: Callable) -> Process | None:
    libc = ctypes.CDLL(None, use_errno=True)
    name = (ctypes.c_int * 3)(CTL_KERN, KERN_PROCARGS2, pid)
    size = ctypes.c_size_t(1 << 20)
    held = ctypes.create_string_buffer(size.value)
    if libc.sysctl(name, 3, held, ctypes.byref(size), None, 0):
        return None
    raw = held.raw[:size.value]
    count = int.from_bytes(raw[:4], sys.byteorder)
    words = raw[4:].split(b"\0", 1)[1].lstrip(b"\0").split(b"\0")
    argv = [os.fsdecode(word) for word in words[:count]]
    if not wanted(argv):
        return None
    listed = subprocess.run(["lsof", "-a", "-d", "cwd", "-p", str(pid), "-Fn"], capture_output=True, text=True).stdout
    cwd = [line[1:] for line in listed.splitlines() if line.startswith("n")]
    return Process(pid, parent, argv, pairs(words[count:]), cwd[0] if cwd else None)


def mine(wanted: Callable[[list[str]], bool]) -> list[Process]:
    """Those of this user whose arguments `wanted` accepts."""
    found = []
    if sys.platform == "darwin":
        listed = subprocess.run(["ps", "-U", str(os.getuid()), "-o", "pid=,ppid="], capture_output=True, text=True).stdout
        for line in listed.splitlines():
            pid, parent = map(int, line.split())
            found.append(of_mac(pid, parent, wanted))
    else:
        for each in os.scandir("/proc"):
            try:
                if each.name.isdigit() and each.stat().st_uid == os.getuid():
                    found.append(of_linux(int(each.name), wanted))
            except OSError:
                continue  # it ended, or is not to be read
    return [each for each in found if each]


def alive(pid: int) -> bool:
    try:
        os.kill(pid, 0)
    except OSError:
        return False
    return True
