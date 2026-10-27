"""A paper's id is the lowercase hex sha256 of its PDF bytes and nothing else."""

from __future__ import annotations

import hashlib
import re

from .refusal import Refusal

SHA256_HEX = re.compile(r"^[0-9a-f]{64}$")
MIN_PREFIX = 4


def paper_id(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def is_paper_id(text: str) -> bool:
    return bool(SHA256_HEX.match(text))


def resolve_prefix(prefix: str, ids: list[str]) -> str:
    prefix = prefix.strip().lower()
    if len(prefix) < MIN_PREFIX or not re.fullmatch(r"[0-9a-f]+", prefix):
        raise Refusal(
            "bad_id",
            f"a paper id: at least {MIN_PREFIX} lowercase hex characters of its sha256",
            "paperbank filter --query '{\"title\": \"<words>\"}' --json id,title",
            given=prefix,
        )
    matches = [i for i in ids if i.startswith(prefix)]
    if not matches:
        raise Refusal(
            "unknown_id",
            "a paper id or unique prefix present in the library",
            "paperbank filter --query '{\"title\": \"<words>\"}' --json id,title",
            given=prefix,
        )
    if len(matches) > 1:
        raise Refusal(
            "ambiguous_id",
            "a longer prefix that matches exactly one paper",
            f"paperbank show {matches[0][:12]}",
            given=prefix,
            candidates=[m[:12] for m in matches[:10]],
        )
    return matches[0]
