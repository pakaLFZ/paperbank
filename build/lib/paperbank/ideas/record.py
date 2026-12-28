"""Idea and gap records: validation, updates with history, and the paper references they carry.

An idea is keyed by a slug its author chooses (`I01-guest-pull`), never by anything computed. A paper
reference is either a library paper (`{"paper": <sha256>}`) or an outside source (`{"doi": ...}`), each
with optional `pages` and a `note` saying what the idea takes from it.
"""

from __future__ import annotations

import re
from pathlib import Path

from ..doi import normalise as normalise_doi
from ..refusal import Refusal

STAGES = ("proposed", "active", "piloted", "archived")
OUTCOMES = ("pending", "positive", "negative", "mixed", "unknown")
NOVELTY = ("unchecked", "open", "partial", "done")
RELATIONS = ("extends", "contradicts", "supports", "uses", "supersedes")
TEXT_FIELDS = ("title", "description", "thesis", "test", "refuted_if", "risks")
VALIDATION = ("sound", "revised", "unsupported", "refuted")
SLUG = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{1,79}$")
GAP_ID = re.compile(r"^G\d{1,4}$")
FIX_SCHEMA = "paperbank schema idea"


def _refuse(missing: str, given: object, fix: str = FIX_SCHEMA) -> Refusal:
    return Refusal("bad_idea", missing, fix, given=given)


def check_slug(slug: str) -> str:
    if not isinstance(slug, str) or not SLUG.match(slug):
        raise _refuse("a slug of 2-80 letters, digits, '.', '_' or '-', starting with a letter or digit", slug)
    return slug


def paper_ref(ref: dict, resolve_paper) -> dict:
    """Normalise one reference; resolve_paper maps an id prefix to a full library sha256 or raises."""
    if not isinstance(ref, dict) or ("paper" in ref) == ("doi" in ref):
        raise _refuse('each reference as {"paper": <id prefix>} or {"doi": <doi>}, plus optional pages and note', ref)
    out = {"paper": resolve_paper(str(ref["paper"]))} if "paper" in ref else {"doi": normalise_doi(str(ref["doi"]))}
    pages = ref.get("pages") or []
    if not isinstance(pages, list) or not all(isinstance(p, int) and p > 0 for p in pages):
        raise _refuse("pages as a list of positive integers", pages)
    if pages:
        out["pages"] = sorted(set(pages))
    if ref.get("note"):
        out["note"] = str(ref["note"])
    return out


def new_idea(data: dict, known_gaps: set[str], resolve_paper, now: str) -> dict:
    if not isinstance(data, dict):
        raise _refuse("a JSON object", data)
    unknown = sorted(set(data) - {"id", "tags", "gaps", "based_on", "stage", "outcome", "novelty", "validation", *TEXT_FIELDS})
    if unknown:
        raise _refuse("only the idea keys listed by `paperbank schema idea`", unknown)
    if not data.get("title") or not data.get("thesis"):
        raise _refuse("at least 'id', 'title' and 'thesis'", sorted(data))
    record = {"schema": "paperbank.idea/1", "id": check_slug(data.get("id", "")), "created": now, "updated": now,
              "stage": "proposed", "outcome": "pending", "novelty": {"status": "unchecked"},
              "tags": [], "gaps": [], "based_on": [], "history": [{"at": now, "event": "created"}]}
    return apply(record, {k: v for k, v in data.items() if k != "id"}, known_gaps, resolve_paper, now, event=None)


def apply(record: dict, changes: dict, known_gaps: set[str], resolve_paper, now: str, event: str | None = "updated") -> dict:
    record = {**record}
    for key, value in changes.items():
        if key in TEXT_FIELDS:
            record[key] = str(value).strip()
        elif key == "stage":
            if value not in STAGES:
                raise _refuse(f"stage in {STAGES}", value)
            record[key] = value
        elif key == "outcome":
            if value not in OUTCOMES:
                raise _refuse(f"outcome in {OUTCOMES}", value)
            record[key] = value
        elif key == "novelty":
            if not isinstance(value, dict) or value.get("status") not in NOVELTY:
                raise _refuse(f'novelty as {{"status": one of {NOVELTY}, "note": ...}}', value)
            record[key] = {**record.get("novelty", {}), **value, "set_at": now}
        elif key == "validation":
            record[key] = validation(value, now)
        elif key == "tags":
            record[key] = sorted({str(t).strip().lower() for t in value if str(t).strip()})
        elif key == "gaps":
            missing = sorted(set(value) - known_gaps)
            if missing:
                raise Refusal("unknown_gap", f"gaps that exist ({sorted(known_gaps) or 'none yet'})",
                              "paperbank ideas gap add --query '{\"id\": \"G1\", \"text\": \"...\"}'", given=missing)
            record[key] = sorted(set(value), key=lambda g: int(g[1:]))
        elif key == "based_on":
            if not isinstance(value, list):
                raise _refuse("based_on as a list of references", value)
            record[key] = [paper_ref(ref, resolve_paper) for ref in value]
        else:
            raise _refuse("only the idea keys listed by `paperbank schema idea`", key)
    if event:
        record["history"] = record.get("history", []) + [{"at": now, "event": event, "fields": sorted(changes)}]
    record["updated"] = now
    return record


def validation(value: dict, now: str) -> dict:
    """{"status": sound|revised|unsupported|refuted, "folder": where the evidence lives, "note": ...}."""
    if not isinstance(value, dict) or value.get("status") not in VALIDATION or not value.get("folder"):
        raise _refuse(f'validation as {{"status": one of {VALIDATION}, "folder": <path>, "note": "..."}}', value)
    folder = Path(str(value["folder"])).expanduser()
    if not folder.is_dir():
        raise Refusal("missing_folder", f"an existing validation folder (got {folder})",
                      f"mkdir -p {folder}  # then put the evidence there and record it again")
    return {"status": value["status"], "folder": str(folder.resolve()), "note": str(value.get("note", "")).strip(),
            "at": now}


def new_gap(data: dict, now: str) -> dict:
    if not isinstance(data, dict) or not GAP_ID.match(str(data.get("id", ""))) or not data.get("text"):
        raise Refusal("bad_gap", 'a gap as {"id": "G<n>", "text": "...", "status": "open"|"closed"}',
                      "paperbank ideas gap add --query '{\"id\": \"G1\", \"text\": \"...\"}'", given=data)
    status = data.get("status", "open")
    if status not in ("open", "closed"):
        raise Refusal("bad_gap", "status open or closed", "paperbank schema gap", given=status)
    return {"schema": "paperbank.gap/1", "id": data["id"], "text": str(data["text"]).strip(), "status": status,
            "updated": now}


def relation(data: dict, resolve_paper) -> dict:
    if not isinstance(data, dict) or data.get("type") not in RELATIONS or not data.get("evidence"):
        raise Refusal("bad_relation", f'{{"from": ref, "to": ref, "type": one of {RELATIONS}, "evidence": "..."}}',
                      "paperbank schema relation", given=data)
    return {"from": paper_ref(data["from"], resolve_paper), "to": paper_ref(data["to"], resolve_paper),
            "type": data["type"], "evidence": str(data["evidence"]).strip()}


def search_words(text: str, limit: int = 14) -> list[str]:
    stop = {"that", "this", "with", "from", "into", "than", "then", "there", "their", "which", "where", "when", "what",
            "does", "each", "about", "under", "over", "along", "against", "because", "between", "would", "could",
            "should", "while", "these", "those", "only", "also", "test", "refuted", "hypothesis", "every", "paper"}
    seen: list[str] = []
    for word in re.findall(r"[A-Za-z][A-Za-z0-9-]{3,}", text):
        w = word.lower()
        if w not in stop and w not in seen:
            seen.append(w)
    return seen[:limit]
