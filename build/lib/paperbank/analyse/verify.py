"""Code-side verification of an agent's analysis: every quote located, every value in its quote.

Takes values and returns values: the analysis dict, the page texts, the registry reference
DOIs and the policy. Items the agent itself answered "no" for in its verification pass are
dropped; items in GROUNDED with no located quote are dropped; other unlocated evidence is
kept with verified=false.
"""

from __future__ import annotations

import re

import jsonschema

from ..locate import locate
from ..schemas import ANALYSIS
from ..tags import split_controlled
from ..textnorm import normalise

GROUNDED = ("claims", "measurements", "limitations", "relations")
LISTS = ("claims", "methods", "materials_systems", "measurements", "limitations", "relations")
NUMBER = re.compile(r"[-+]?\d+(?:[.,]\d+)?(?:\s*[x×]\s*10\s*\^?\s*[-+]?\d+)?(?:e[-+]?\d+)?", re.IGNORECASE)


def schema_errors(analysis: dict) -> list[str]:
    validator = jsonschema.Draft202012Validator(ANALYSIS)
    return [f"{'/'.join(map(str, e.path)) or '(root)'}: {e.message}" for e in validator.iter_errors(analysis)][:20]


def check_evidence(evidence: list, pages: list[str], policy: dict) -> int:
    located = 0
    for ev in evidence or []:
        page = ev.get("page")
        quote = str(ev.get("quote") or "")
        ev.pop("start", None)
        ev.pop("end", None)
        if len(quote.split()) > policy["quote_max_words"] * 2:
            ev.update(verified=False, check="quote_too_long")
            continue
        if not isinstance(page, int) or not 1 <= page <= len(pages):
            ev.update(verified=False, check="page_out_of_range")
            continue
        found = locate(quote, pages[page - 1], policy["quote_fuzzy_min"])
        if found is None:
            neighbours = [p for p in (page - 1, page + 1) if 1 <= p <= len(pages)]
            for other in neighbours:
                found = locate(quote, pages[other - 1], policy["quote_fuzzy_min"])
                if found:
                    ev["page"] = other
                    found["check"] += ":moved-page"
                    break
        if found:
            ev.update(start=found["start"], end=found["end"], verified=True, check=found["check"])
            located += 1
        else:
            ev.update(verified=False, check="not_found_on_page")
    return located


def value_in_quote(value: str, evidence: list) -> bool:
    numbers = NUMBER.findall(str(value or ""))
    if not numbers:
        return True
    quotes = " ".join(normalise(str(ev.get("quote", ""))) for ev in evidence if ev.get("verified"))
    compact = quotes.replace(" ", "")
    return all(normalise(n).replace(" ", "") in compact for n in numbers)


def rejected_items(analysis: dict) -> set[tuple[str, int]]:
    out = set()
    for entry in analysis.get("verification") or []:
        m = re.fullmatch(r"\s*(\w+)\[(\d+)\]\s*", str(entry.get("item", "")))
        if m and entry.get("answer") == "no":
            out.add((m.group(1), int(m.group(2))))
    return out


def verify(analysis: dict, pages: list[str], reference_dois: set[str], policy: dict) -> tuple[dict, dict]:
    stats = {"evidence_verified": 0, "evidence_unverified": 0, "dropped": {}}
    rejected = rejected_items(analysis)

    def drop(field: str, reason: str) -> None:
        stats["dropped"].setdefault(field, {}).setdefault(reason, 0)
        stats["dropped"][field][reason] += 1

    rq = analysis.get("research_question") or {}
    stats["evidence_verified"] += check_evidence(rq.get("evidence"), pages, policy)
    for field in LISTS:
        kept = []
        for n, item in enumerate(analysis.get(field) or []):
            if (field, n) in rejected:
                drop(field, "agent_answered_no")
                continue
            evidence = item.get("evidence") or []
            located = check_evidence(evidence, pages, policy)
            stats["evidence_verified"] += located
            stats["evidence_unverified"] += len(evidence) - located
            if field in GROUNDED and located == 0:
                drop(field, "no_located_quote")
                continue
            if field == "measurements" and not value_in_quote(item.get("value"), evidence):
                drop(field, "value_not_in_quote")
                continue
            if field == "relations":
                target = str(item.get("target_doi", "")).lower()
                if target not in reference_dois:
                    drop(field, "target_not_in_reference_list")
                    continue
                item["target_doi"] = target
            kept.append(item)
        analysis[field] = kept
    tags = analysis.get("tags") or {}
    controlled, other = split_controlled(tags.get("controlled", []), policy["tag_vocabulary"])
    known_new, proposed = split_controlled(tags.get("proposed_new", []), policy["tag_vocabulary"])
    analysis["tags"] = {"controlled": sorted(set(controlled + known_new)), "proposed_new": sorted(set(other + proposed))}
    return analysis, stats
