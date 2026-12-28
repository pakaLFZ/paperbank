"""JSON Schemas for what paperbank stores and returns. `paperbank schema <name>` prints them."""

from __future__ import annotations

from .policy import DEFAULT_POLICY, REQUIRED
from .query import KEYS

STR = {"type": ["string", "null"]}
EVIDENCE = {
    "type": "object",
    "required": ["page", "quote"],
    "properties": {
        "page": {"type": "integer", "minimum": 1},
        "quote": {"type": "string", "description": "verbatim from that page, at most 25 words"},
        "kind": {"enum": ["stated", "inferred"]},
        "start": {"type": "integer"}, "end": {"type": "integer"},
        "verified": {"type": "boolean", "description": "written by paperbank, never by the agent"},
        "check": {"type": "string"},
    },
}
EVS = {"type": "array", "items": EVIDENCE}


def _items(props: dict, required: list[str]) -> dict:
    return {"type": "array", "items": {"type": "object", "required": required,
                                       "properties": {**props, "evidence": EVS}}}


ANALYSIS = {
    "$id": "paperbank.analysis/1",
    "type": "object",
    "required": ["study_type", "research_question", "claims", "methods", "materials_systems", "measurements",
                 "limitations", "relations", "tags", "summary_3_sentences", "not_found"],
    "properties": {
        "study_type": {"enum": ["experimental", "theory", "simulation", "review", "methods", "mixed"]},
        "research_question": {"type": "object", "required": ["text"], "properties": {"text": STR, "evidence": EVS}},
        "claims": _items({"text": STR, "kind": {"enum": ["headline", "supporting", "negative"]},
                          "conditions": STR, "strength": {"enum": ["strong", "weak", "speculative"]}},
                         ["text", "kind", "evidence"]),
        "methods": _items({"name": STR, "summary": STR, "novel_vs_prior": {"type": ["boolean", "null"]},
                           "params": {"type": "array", "items": {"type": "object"}}}, ["name", "evidence"]),
        "materials_systems": _items({"name": STR, "role": STR, "composition_or_structure": STR},
                                    ["name", "evidence"]),
        "measurements": _items({"quantity": STR, "value": STR, "unit": STR, "uncertainty": STR, "material": STR,
                                "conditions": STR, "compared_to": STR, "figure_or_table": STR},
                               ["quantity", "value", "evidence"]),
        "limitations": _items({"text": STR, "who": {"enum": ["authors", "inferred"]}}, ["text", "evidence"]),
        "relations": _items({"type": {"enum": ["extends", "contradicts", "uses", "compares"]},
                             "target_doi": {"type": "string"}}, ["type", "target_doi", "evidence"]),
        "tags": {"type": "object", "properties": {"controlled": {"type": "array", "items": {"type": "string"}},
                                                  "proposed_new": {"type": "array", "items": {"type": "string"}}}},
        "summary_3_sentences": {"type": "string"},
        "verification": {"type": "array", "items": {"type": "object", "required": ["item", "answer"],
                                                    "properties": {"item": {"type": "string"},
                                                                   "answer": {"enum": ["yes", "no"]}}}},
        "not_found": {"type": "array", "items": {"type": "string"}},
    },
}

RECORD = {
    "$id": "paperbank.record/1",
    "type": "object",
    "required": ["schema", "id", "kind", "file", "csl", "resolution", "text", "by_name"],
    "properties": {
        "id": {"type": "string", "pattern": "^[0-9a-f]{64}$"},
        "kind": {"enum": ["paper", "supporting-information"]},
        "parent": {"type": ["string", "null"]},
        "parent_doi": {"type": "string"},
        "manuscript": {"type": "boolean"},
        "file": {"type": "object", "required": ["sha256", "bytes", "pages", "source_name"]},
        "csl": {"type": "object", "required": ["id", "type", "title", "citation-key"],
                "description": "CSL-JSON from the DOI registry, or, for a document without a DOI, stated by a person "
                               "with `review resolve --no-doi`; never written by a model"},
        "resolution": {"type": "object", "required": ["method", "confirmed"],
                       "description": "method: doi-page | doi-filename | title-query | arxiv | manual (a DOI given to "
                                      "`review resolve --doi`) | stated-no-doi"},
        "text": {"type": "object", "required": ["engine"]},
        "by_name": {"type": "string"},
    },
}

ENVELOPE = {
    "$id": "paperbank.envelope/1",
    "oneOf": [
        {"type": "object", "required": ["ok", "command", "data", "warnings"],
         "properties": {"ok": {"const": True}, "command": {"type": "string"}, "warnings": {"type": "array"}}},
        {"type": "object", "required": ["ok", "command", "error"],
         "properties": {"ok": {"const": False}, "command": {"type": "string"},
                        "error": {"type": "object", "required": ["code", "missing", "fix"]}}},
    ],
}

QUERY = {
    "$id": "paperbank.query/1",
    "type": "object",
    "additionalProperties": False,
    "properties": {key: {} for key in KEYS},
    "description": "All keys must hold. id: sha256 prefix; title: words; author: substring; year: int or "
                   "{gte,lte}; container: substring; doi: string or null; type: CSL type; kind: paper | "
                   "supporting-information; tags: {all,any}; study_type; measurement: {quantity,unit}; analysed: bool",
}

POLICY = {"$id": "paperbank.policy/1", "type": "object", "required": sorted(REQUIRED),
          "default": DEFAULT_POLICY}

REF = {"type": "object", "description": '{"paper": <library id prefix>} or {"doi": <doi>}, plus optional pages and note',
       "properties": {"paper": {"type": "string"}, "doi": {"type": "string"},
                      "pages": {"type": "array", "items": {"type": "integer"}}, "note": {"type": "string"}}}
IDEA = {
    "$id": "paperbank.idea/1",
    "type": "object",
    "required": ["id", "title", "thesis"],
    "description": "Input for `ideas add`; `ideas update` takes any subset except id. Stored records add created, "
                   "updated and history. A list filter takes stage, outcome, gap, tag, paper, doi, text, novelty, validation.",
    "properties": {
        "id": {"type": "string", "pattern": "^[A-Za-z0-9][A-Za-z0-9._-]{1,79}$"},
        "title": {"type": "string"}, "description": {"type": "string"}, "thesis": {"type": "string"},
        "test": {"type": "string"}, "refuted_if": {"type": "string"}, "risks": {"type": "string"},
        "stage": {"enum": ["proposed", "active", "piloted", "archived"]},
        "outcome": {"enum": ["pending", "positive", "negative", "mixed", "unknown"]},
        "gaps": {"type": "array", "items": {"type": "string", "pattern": "^G\\d+$"}},
        "tags": {"type": "array", "items": {"type": "string"}},
        "based_on": {"type": "array", "items": REF},
        "novelty": {"type": "object", "properties": {"status": {"enum": ["unchecked", "open", "partial", "done"]},
                                                     "note": {"type": "string"}}},
        "validation": {"type": "object", "required": ["status", "folder"],
                       "properties": {"status": {"enum": ["sound", "revised", "unsupported", "refuted"]},
                                      "folder": {"type": "string", "description": "an existing folder holding the evidence"},
                                      "note": {"type": "string"}}},
    },
}
GAP = {"$id": "paperbank.gap/1", "type": "object", "required": ["id", "text"],
       "properties": {"id": {"type": "string", "pattern": "^G\\d+$"}, "text": {"type": "string"},
                      "status": {"enum": ["open", "closed"]}}}
RELATION = {"$id": "paperbank.relation/1", "type": "object", "required": ["from", "to", "type", "evidence"],
            "properties": {"from": REF, "to": REF, "evidence": {"type": "string"},
                           "type": {"enum": ["extends", "contradicts", "supports", "uses", "supersedes"]}}}

ALL = {"analysis": ANALYSIS, "record": RECORD, "envelope": ENVELOPE, "query": QUERY, "policy": POLICY, "idea": IDEA, "gap": GAP,
       "relation": RELATION}
