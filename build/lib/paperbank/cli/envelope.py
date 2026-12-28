"""Every command prints one JSON envelope; a refusal exits with status 2."""

from __future__ import annotations

import json
import sys

from ..refusal import Refusal


def select_fields(data, fields: list[str] | None):
    if not fields:
        return data
    if isinstance(data, list):
        return [select_fields(item, fields) for item in data]
    if isinstance(data, dict):
        if any(f in data for f in fields):
            return {f: data.get(f) for f in fields}
        return {k: select_fields(v, fields) if isinstance(v, list) else v for k, v in data.items()}
    return data


def emit(command: str, data, warnings: list[str], fmt: str, fields: list[str] | None) -> int:
    body = {"ok": True, "command": command, "data": select_fields(data, fields), "warnings": warnings}
    print(json.dumps(body, ensure_ascii=False, indent=2 if fmt == "pretty" else None))
    return 0


def refuse(command: str, refusal: Refusal, fmt: str) -> int:
    body = {"ok": False, "command": command, "error": refusal.as_dict()}
    print(json.dumps(body, ensure_ascii=False, indent=2 if fmt == "pretty" else None))
    return 2


def read_query(text: str | None, fix: str = "paperbank schema query") -> object:
    if text is None:
        return {}
    if text == "-":
        text = sys.stdin.read()
    elif text.startswith("@"):
        with open(text[1:], encoding="utf-8") as fh:
            text = fh.read()
    try:
        return json.loads(text)
    except json.JSONDecodeError as err:
        raise Refusal("bad_json", f"valid JSON ({err.msg} at char {err.pos})", fix,
                      given=text[:200]) from None
