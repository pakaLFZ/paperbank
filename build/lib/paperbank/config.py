"""Where the library lives. Resolved from $PAPERBANK_CONFIG, ./paperbank.json, then ~/.config/paperbank/config.json."""

from __future__ import annotations

import json
import os
from pathlib import Path

from .refusal import Refusal

DEFAULTS = {
    "mailto": None,
    "port": 8890,
    "engine": "docling",
    "fallback_engine": "pymupdf",
    "engine_timeout_s": 600,
    "engine_threads": 8,
    "ingest_jobs": 5,
    "openalex_key_file": None,
    "pi": {"bin": "pi", "model": "matsci/deepseek-v4-flash", "thinking": "low", "jobs": 16, "timeout_s": 1800},
}


def candidates() -> list[Path]:
    out = []
    if os.environ.get("PAPERBANK_CONFIG"):
        out.append(Path(os.environ["PAPERBANK_CONFIG"]).expanduser())
    out.append(Path.cwd() / "paperbank.json")
    out.append(Path.home() / ".config" / "paperbank" / "config.json")
    return out


def load() -> dict:
    for path in candidates():
        if path.is_file():
            data = json.loads(path.read_text(encoding="utf-8"))
            if "root" not in data:
                raise Refusal("config_incomplete", f"'root' in {path}", "paperbank init --root <data dir>")
            merged = {**DEFAULTS, **data, "pi": {**DEFAULTS["pi"], **data.get("pi", {})}}
            merged["_path"] = str(path)
            return merged
    raise Refusal("no_config", "a config file at one of: " + ", ".join(str(p) for p in candidates()),
                  "paperbank init --root <data dir>")


def write(root: Path, mailto: str | None, path: Path | None = None) -> Path:
    target = path or (Path(os.environ["PAPERBANK_CONFIG"]).expanduser() if os.environ.get("PAPERBANK_CONFIG")
                      else Path.home() / ".config" / "paperbank" / "config.json")
    data = json.loads(target.read_text(encoding="utf-8")) if target.is_file() else {}
    data["root"] = str(root)
    if mailto:
        data["mailto"] = mailto
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(data, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    return target
