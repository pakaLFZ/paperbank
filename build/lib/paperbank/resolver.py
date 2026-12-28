"""Registry lookups: DOI content negotiation (Crossref and DataCite), Crossref title query, arXiv via manubot.

Network goes through urllib, which honours https_proxy from the environment. A 429 or 5xx is
retried with backoff; anything else that fails returns None so ingest can send the paper to review.
"""

from __future__ import annotations

import importlib.util
import json
import time
import urllib.error
import urllib.parse
import urllib.request

from . import __version__

CSL_JSON = "application/vnd.citationstyles.csl+json"
RETRIES = 4
TIMEOUT_S = 30


def _agent(mailto: str | None) -> str:
    contact = f"; mailto:{mailto}" if mailto else ""
    return f"paperbank/{__version__} (https://github.com/pakaLFZ/paperbank{contact})"


def _get(url: str, accept: str, mailto: str | None) -> bytes | None:
    request = urllib.request.Request(url, headers={"Accept": accept, "User-Agent": _agent(mailto)})
    delay = 2.0
    for attempt in range(RETRIES):
        try:
            with urllib.request.urlopen(request, timeout=TIMEOUT_S) as response:
                return response.read()
        except urllib.error.HTTPError as err:
            if err.code in (404, 400, 406):
                return None
            if err.code not in (429, 500, 502, 503, 504) or attempt == RETRIES - 1:
                raise
        except (urllib.error.URLError, TimeoutError):
            if attempt == RETRIES - 1:
                raise
        time.sleep(delay)
        delay *= 2
    return None


def csl_for_doi(doi: str, mailto: str | None) -> tuple[bytes, dict] | None:
    raw = _get(f"https://doi.org/{urllib.parse.quote(doi, safe='/:;()._-')}", CSL_JSON, mailto)
    if not raw:
        return None
    try:
        item = json.loads(raw)
    except json.JSONDecodeError:
        return None
    return (raw, item) if isinstance(item, dict) and item.get("title") else None


def registry_of(item: dict) -> str:
    source = str(item.get("source", "")).lower()
    if "crossref" in source:
        return "crossref"
    if "datacite" in source or item.get("publisher") in ("arXiv", "Zenodo"):
        return "datacite"
    return "doi.org"


def crossref_title_query(text: str, mailto: str | None, rows: int = 5) -> list[dict]:
    params = {"query.bibliographic": text[:400], "rows": str(rows),
              "select": "DOI,title,author,issued,container-title,type"}
    if mailto:
        params["mailto"] = mailto
    raw = _get("https://api.crossref.org/works?" + urllib.parse.urlencode(params), "application/json", mailto)
    if not raw:
        return []
    return json.loads(raw).get("message", {}).get("items", [])


def manubot_available() -> bool:
    return importlib.util.find_spec("manubot") is not None


def csl_for_arxiv(arxiv_id: str) -> tuple[bytes, dict] | None:
    if not manubot_available():
        return None
    from manubot.cite.citekey import citekey_to_csl_item

    try:
        item = citekey_to_csl_item(f"arxiv:{arxiv_id}")
    except Exception:
        return None
    return json.dumps(item).encode(), item
