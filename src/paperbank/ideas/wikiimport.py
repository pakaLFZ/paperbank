"""Read an ARIS research-wiki folder (gap_map.md, ideas/*.md, papers/*.md) into idea and gap data.

A wiki paper becomes a library reference when its tags carry `pb:<sha8>`, otherwise a DOI reference.
"""

from __future__ import annotations

import re
from pathlib import Path

from ..refusal import Refusal


def frontmatter(text: str) -> tuple[dict, str]:
    m = re.match(r"^---\n(.*?)\n---\n(.*)$", text, re.S)
    if not m:
        return {}, text
    meta = {}
    for line in m.group(1).splitlines():
        key, _, value = line.partition(":")
        value = value.strip()
        if value.startswith("["):
            meta[key.strip()] = re.findall(r'"([^"]*)"', value)
        else:
            meta[key.strip()] = value.strip('"')
    return meta, m.group(2)


def section(body: str, title: str) -> str:
    m = re.search(rf"^## {re.escape(title)}\n(.*?)(?=^## |\Z)", body, re.S | re.M)
    text = m.group(1).strip() if m else ""
    return "" if text.startswith("_TODO") else text


def read_wiki(folder: Path) -> tuple[list[dict], list[dict]]:
    if not (folder / "ideas").is_dir() or not (folder / "gap_map.md").is_file():
        raise Refusal("not_a_wiki", f"a research-wiki folder with ideas/ and gap_map.md (got {folder})",
                      "paperbank ideas import-wiki <path to research-wiki>")
    gaps = [{"id": m.group(1), "text": m.group(2).strip()}
            for m in re.finditer(r"^- \*\*(G\d+)\*\* (.+)$", (folder / "gap_map.md").read_text(encoding="utf-8"), re.M)]
    refs = {}
    for page in (folder / "papers").glob("*.md"):
        meta, body = frontmatter(page.read_text(encoding="utf-8"))
        library = next((t[3:] for t in meta.get("tags", []) if t.startswith("pb:")), None)
        doi_match = re.search(r"doi:\s*\"?([^\"\n]+)", page.read_text(encoding="utf-8"))
        thesis = section(body, "One-line thesis")
        ref = {"paper": library} if library else {"doi": doi_match.group(1).strip() if doi_match else ""}
        if thesis:
            ref["note"] = thesis
        refs[meta.get("node_id", f"paper:{page.stem}")] = ref
    ideas = []
    for page in sorted((folder / "ideas").glob("*.md")):
        meta, body = frontmatter(page.read_text(encoding="utf-8"))
        lead = body.split("## Thesis")[0].strip().splitlines()
        description = next((line for line in reversed(lead) if line and not line.startswith(("#", "**stage"))), "")
        ideas.append({
            "id": meta["node_id"].split(":", 1)[1], "title": meta.get("title", page.stem), "description": description,
            "thesis": section(body, "Thesis"), "risks": section(body, "Key risks"),
            "stage": meta.get("stage", "proposed"), "outcome": meta.get("outcome", "pending"),
            "tags": meta.get("tags", []), "gaps": [g.split(":", 1)[-1] for g in meta.get("target_gaps", [])],
            "based_on": [refs[b] for b in meta.get("based_on", []) if b in refs and (refs[b].get("paper") or refs[b].get("doi"))],
        })
    return gaps, ideas
