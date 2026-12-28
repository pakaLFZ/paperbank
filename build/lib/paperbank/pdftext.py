"""PDF to a list of page texts. Each engine runs in a child process with a timeout.

Engines: "docling" (layout- and table-aware, Markdown per page) and "pymupdf" (plain text).
Both are optional extras; a missing engine is refused with its install command.
"""

from __future__ import annotations

import importlib.util
import json
import os
import subprocess
import sys
from importlib.metadata import version
from pathlib import Path

from .refusal import Refusal
from .portable import utf8_env

MODULES = {"docling": "docling", "pymupdf": "pymupdf"}
# The Python of an older paperbank on the same host that has docling when this one has not (hosting.py writes it).
LENT = Path(sys.prefix) / "docling-python"


def available(engine: str) -> bool:
    return engine in MODULES and importlib.util.find_spec(MODULES[engine]) is not None


def python_for(engine: str) -> str | None:
    """The Python that runs this engine, or None."""
    if available(engine):
        return sys.executable
    if engine == "docling" and LENT.is_file() and Path(LENT.read_text(encoding="utf-8")).is_file():
        return LENT.read_text(encoding="utf-8")
    return None


def require(engine: str) -> None:
    if engine not in MODULES:
        raise Refusal("unknown_engine", f"one of {sorted(MODULES)}", "set \"engine\" in the paperbank config")
    if not python_for(engine):
        raise Refusal("missing_extra", f"the {engine} text engine", f"pip install 'paperbank[{engine}]'")


def engine_version(engine: str) -> str:
    if available(engine):
        return f"{engine} {version(MODULES[engine])}"
    asked = [python_for(engine), "-c", f"from importlib.metadata import version; print(version({MODULES[engine]!r}))"]
    return f"{engine} {subprocess.run(asked, capture_output=True, text=True, check=True).stdout.strip()}"


def extract(pdf_path: str, engine: str, timeout_s: float, threads: int) -> tuple[list[str], str]:
    """Run one engine on one PDF in a child process: (page texts, raw text of pages 1-2).

    Raises RuntimeError on failure or timeout.
    """
    require(engine)
    child = ["-m", "paperbank.pdftext_child"]
    if not available(engine):
        child = ["-I", "-X", "utf8", str(Path(__file__).with_name("pdftext_child.py"))]
    env = {**os.environ, "OMP_NUM_THREADS": str(threads), "MKL_NUM_THREADS": str(threads),
           "TORCH_NUM_THREADS": str(threads), "TOKENIZERS_PARALLELISM": "false"}
    try:
        done = subprocess.run([python_for(engine), *child, engine, pdf_path, str(threads)],
                              capture_output=True, text=True, encoding="utf-8", timeout=timeout_s, env=utf8_env(env),
                              stdin=subprocess.DEVNULL)
    except subprocess.TimeoutExpired:
        raise RuntimeError(f"{engine} timed out after {timeout_s:.0f} s") from None
    if done.returncode != 0:
        tail = (done.stderr or "").strip().splitlines()[-3:]
        raise RuntimeError(f"{engine} failed: {' | '.join(tail)}")
    out = json.loads(done.stdout.strip().split("\n")[-1])
    pages = out.get("pages") if isinstance(out, dict) else None
    if not pages:
        raise RuntimeError(f"{engine} returned no pages")
    return pages, out.get("head_raw") or ""
