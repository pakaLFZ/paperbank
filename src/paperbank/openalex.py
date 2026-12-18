"""OpenAlex API: keyword search, forward hops (works citing X), backward hops (X's references).

Requests go out without a key, on OpenAlex's free shared budget. When it answers 429 (budget used up) or 401
(a request only keys may make, such as paging past the first page of citing works), the rest of the run sends the key from $OPENALEX_API_KEY or the file named by `openalex_key_file` in the config.
"""

from __future__ import annotations

import json
import os
import re
import threading
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from . import works
from .refusal import Refusal
from .resolver import _agent

API = "https://api.openalex.org/works"
PAGE = 200
THREADS = 8
TIMEOUT_S = 60


class Client:
    def __init__(self, cfg: dict) -> None:
        self.mailto = cfg.get("mailto")
        self.key_file = cfg.get("openalex_key_file")
        self.keyed = False
        self._lock = threading.Lock()

    def key(self) -> str:
        if os.environ.get("OPENALEX_API_KEY"):
            return os.environ["OPENALEX_API_KEY"]
        if self.key_file and Path(self.key_file).expanduser().is_file():
            return Path(self.key_file).expanduser().read_text(encoding="utf-8").strip()
        raise Refusal("openalex_budget_used", "an OpenAlex API key (the free shared budget is used up)",
                      "put the key in a file and set \"openalex_key_file\" in the paperbank config, "
                      "or export OPENALEX_API_KEY")

    def get(self, params: dict) -> dict:
        params = {**params, "select": works.FIELDS}
        for _ in range(2):
            query = {**params, "api_key": self.key()} if self.keyed else params
            request = urllib.request.Request(f"{API}?{urllib.parse.urlencode(query)}",
                                             headers={"User-Agent": _agent(self.mailto)})
            try:
                with urllib.request.urlopen(request, timeout=TIMEOUT_S) as response:
                    return json.load(response)
            except urllib.error.HTTPError as err:
                if err.code in (401, 429) and "api_key" not in query:
                    with self._lock:
                        self.keyed = True
                    continue
                raise Refusal("openalex_refused", f"an answer from OpenAlex (HTTP {err.code})",
                              "check the query; paperbank doctor checks the network",
                              given=err.read()[:300].decode(errors="replace")) from None
            except (urllib.error.URLError, TimeoutError) as err:
                raise Refusal("openalex_unreachable", f"a connection to {API} ({err})", "paperbank doctor") from None
        raise Refusal("openalex_budget_used", "a key OpenAlex accepts", "check the key in openalex_key_file")

    def resolve(self, name: str) -> str:
        if re.fullmatch(r"W\d+", name):
            return name
        if name.startswith(("10.", "https://doi.org/")):
            found = self.get({"filter": f"doi:{works.doi_key(name)}"})["results"]
        else:
            found = self.get({"search": name, "per-page": 1})["results"]
        if not found:
            raise Refusal("no_openalex_match", f"an OpenAlex work matching {name!r}",
                          "paperbank openalex find '<DOI>' or fewer title words")
        return works.short_id(found[0]["id"])

    def every(self, filter_: str, limit: int) -> list[dict]:
        found, cursor = [], "*"
        while cursor and len(found) < limit:
            page = self.get({"filter": filter_, "per-page": PAGE, "cursor": cursor})
            found += page["results"]
            cursor = page["meta"].get("next_cursor") if page["results"] else None
        return found[:limit]

    def by_ids(self, ids: list[str]) -> list[dict]:
        chunks = [ids[i:i + 50] for i in range(0, len(ids), 50)]
        with ThreadPoolExecutor(THREADS) as pool:
            pages = pool.map(lambda c: self.get({"filter": "openalex:" + "|".join(c), "per-page": 50})["results"],
                             chunks)
        return [w for page in pages for w in page]

    def search(self, queries: list[str], per_query: int, year_from: int | None) -> list[dict]:
        def one(query: str):
            params = {"search": query, "per-page": per_query}
            if year_from:
                params["filter"] = f"from_publication_date:{year_from}-01-01"
            return [works.record(w, query) for w in self.get(params)["results"]]
        with ThreadPoolExecutor(THREADS) as pool:
            return [r for rows in pool.map(one, queries) for r in rows]

    def cites(self, names: list[str], limit: int) -> list[dict]:
        def one(name: str):
            seed = self.resolve(name)
            return [works.record(w, f"cites {seed}") for w in self.every(f"cites:{seed}", limit)]
        with ThreadPoolExecutor(THREADS) as pool:
            return [r for rows in pool.map(one, names) for r in rows]

    def refs(self, names: list[str]) -> list[dict]:
        rows = []
        for name in names:
            seed = self.resolve(name)
            listed = self.get({"filter": f"openalex:{seed}"})["results"][0].get("referenced_works") or []
            rows += [works.record(w, f"cited by {seed}") for w in self.by_ids([works.short_id(r) for r in listed])]
        return rows

    def find(self, names: list[str]) -> list[dict]:
        return [works.record(w, "find") for w in self.by_ids([self.resolve(n) for n in names])]
