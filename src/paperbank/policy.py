"""The policy decides what counts: dedupe actions, thresholds, markers, tag vocabulary.

A policy is plain JSON. Its digest is the sha256 of its canonical form (sorted keys,
no whitespace), so any analysis can say which policy judged it.
"""

from __future__ import annotations

import hashlib
import json

from .refusal import Refusal

DEFAULT_POLICY = {
    "version": 1,
    "dedupe": {"sha256": "delete", "confirmed_doi": "delete", "unconfirmed": "review"},
    "title_match_min": 0.85,
    "si_patterns": [
        r"^\W*supporting information",
        r"^\W*supplementary (information|material|data)",
        r"electronic supplementary information \(esi\) for",
        r"^\W*supplemental (information|material)",
    ],
    "si_line_patterns": [
        r"^\W*(supporting|supplementary|supplemental) (information|materials?|data|text|figures?) for\b",
        r"^\W*electronic supplementary information\b",
        r"^\W*this pdf file includes\b",
    ],
    "si_line_window": 60,
    "si_filename_patterns": [
        r"[_\-. ](sm|si|esi|esm|supp|suppl|supplementary|supporting)([_\-. (]|\d|$)",
        r"moesm\d",
        r"-sup-\d{4}",
        r"(^|[^a-z])mmc\d+\.pdf$",
    ],
    "duplicate_pages_diff_max": 2,
    "related_block_patterns": [
        r"^\W*(you may also like|you might also like|related content|related articles|recent citations|people also read|more like this|similar articles)\W*$",
    ],
    "cite_line_patterns": [r"to cite this (article|paper)\W"],
    "long_document_pages": 100,
    "registry_pages_ratio_max": 3,
    "cite_page_patterns": [
        r"how to cite", r"please cite", r"must be cited", r"should be cited", r"cite (it|this|them) as",
        r"citing (this|the) (software|program|manual|document)",
    ],
    "si_doi_suffixes": [r"\.s\d{3}$", r"/suppl(?:_file)?/.*$", r"\.sup-?\d+$"],
    "manuscript_patterns": [
        r"accepted manuscript",
        r"author'?s? accepted manuscript",
        r"just accepted",
        r"this is the peer reviewed version",
        r"arxiv:\d{4}\.\d{4,5}",
    ],
    "tag_vocabulary": [
        "mof", "battery", "opd", "mlip", "simulation", "experiment", "review", "methods",
        "static-siting", "host-dynamics", "transport-kinetics", "in-situ-xrd",
    ],
    "tag_promote_min_uses": 3,
    "read_max_bytes": 40000,
    "quote_max_words": 25,
    "quote_fuzzy_min": 0.9,
    "analysis_schema": "paperbank.analysis/1",
    "cited_match_words_min": 5,
    "cited_title_words_min": 4,
    "searched_title_together_min": 0.7,
    "searched_title_words_min": 4,
}

# Keys added after libraries were made: a policy file written before them takes their default here, so the file, and its digest, stay as they were.
LATER = ("cited_match_words_min", "cited_title_words_min", "searched_title_together_min", "searched_title_words_min")
REQUIRED = set(DEFAULT_POLICY) - set(LATER)


def canonical(policy: dict) -> bytes:
    return json.dumps(policy, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()


def digest(policy: dict) -> str:
    return hashlib.sha256(canonical(policy)).hexdigest()


def setting(policy: dict, key: str):
    return policy.get(key, DEFAULT_POLICY[key])


def check(policy: dict) -> dict:
    missing = sorted(REQUIRED - set(policy))
    if missing:
        raise Refusal(
            "policy_incomplete",
            f"policy keys {missing}",
            "paperbank schema policy  # then add the keys, or delete the file to fall back to the default",
        )
    return policy
