"""Run one pi session per paper, at most `jobs` at a time, and keep only verified output.

A run is rejected unless every page was served to the agent. Coverage is read from two
independent records: paperbank's own read log (PAPERBANK_RUN) and pi's JSON tool-call stream.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import signal
import subprocess
import sys
import tempfile
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from importlib.resources import files
from pathlib import Path

from .. import pages as pages_mod
from .. import policy as policy_mod
from ..portable import detached, kill_group
from ..store import Store, now, read_json, write_json
from .verify import schema_errors, verify

ATTEMPTS = 3


GROUPS = {
    "core": ["study_type", "research_question", "claims", "tags", "summary_3_sentences", "verification"],
    "methods": ["methods", "materials_systems"],
    "measurements": ["measurements", "verification"],
    "context": ["limitations", "relations"],
}
MAX_ITEMS = 12
LIVE: set[int] = set()
KEPT_EVENTS = {"tool_execution_start", "tool_execution_end", "agent_end", "auto_retry_start", "auto_retry_end",
               "compaction_start", "session"}


def prompt_template() -> str:
    return files("paperbank.analyse").joinpath("prompt.md").read_text(encoding="utf-8")


def prompt_version() -> str:
    return hashlib.sha256(prompt_template().encode()).hexdigest()


def prompt_parts() -> tuple[str, dict[str, str]]:
    head, *sections = re.split(r"^=== group: ", prompt_template(), flags=re.MULTILINE)
    groups = {}
    for section in sections:
        name, _, body = section.partition("\n")
        groups[name.strip()] = body.strip()
    return head, groups


def paperbank_bin() -> str:
    return str(Path(sys.executable).with_name("paperbank"))


def reference_list(folder: Path) -> tuple[str, set[str]]:
    refs = (read_json(folder / "crossref.json") or {}).get("reference") or []
    lines, dois = [], set()
    for ref in refs:
        if not ref.get("DOI"):
            continue
        doi = ref["DOI"].lower()
        dois.add(doi)
        label = ref.get("unstructured") or " ".join(str(ref.get(k, "")) for k in ("author", "year", "article-title"))
        lines.append(f"- {doi}: {' '.join(label.split())[:160]}")
    return ("\n".join(lines) or "(none with DOIs)"), dois


def build_prompt(group: str, record: dict, total_pages: int, references: str, policy: dict) -> str:
    head, groups = prompt_parts()
    keys = [k for k in GROUPS[group] if k != "verification"] + (["verification"] if "verification" in GROUPS[group] else [])
    values = dict(id=record["id"][:12], title=record["csl"].get("title", ""), total_pages=total_pages,
                  paperbank=paperbank_bin(), vocabulary=", ".join(policy["tag_vocabulary"]),
                  references=references, keys=", ".join(keys), max_items=MAX_ITEMS)
    task = groups[group].format(**values)
    return head.format(task=task, **values)


def final_text(events: list[dict]) -> str:
    for event in reversed(events):
        if event.get("type") == "agent_end":
            for message in reversed(event.get("messages") or []):
                if message.get("role") == "assistant":
                    return "".join(c.get("text", "") for c in message.get("content") or [] if c.get("type") == "text")
    return ""


def pages_seen_by_pi(events: list[dict], paper: str) -> set[int]:
    seen: set[int] = set()
    for event in events:
        if event.get("type") != "tool_execution_end":
            continue
        result = json.dumps(event.get("result"))
        if paper[:12] not in result:
            continue
        for n in re.findall(r'\\"page\\": (\d+)', result) + re.findall(r'"page": (\d+)', result):
            seen.add(int(n))
    return seen


def pages_served(store: Store, run: str, paper: str) -> set[int]:
    path = store.root / "log" / "reads" / f"{run}.jsonl"
    served: set[int] = set()
    if path.is_file():
        for line in path.read_text(encoding="utf-8").splitlines():
            entry = json.loads(line)
            if entry.get("id") == paper:
                served.update(entry.get("pages", []))
    return served


def parse_json(text: str) -> dict | None:
    text = re.sub(r"^```(?:json)?|```$", "", text.strip(), flags=re.MULTILINE).strip()
    start, end = text.find("{"), text.rfind("}")
    if start < 0 or end <= start:
        return None
    try:
        value = json.loads(text[start : end + 1])
    except json.JSONDecodeError:
        return None
    return value if isinstance(value, dict) else None


def call_pi(cfg: dict, prompt: str, run: str, log_path: Path) -> tuple[list[dict], str, int]:
    """Run pi in its own process group; keep only the events needed for coverage and the answer."""
    pi = cfg["pi"]
    env = {**os.environ, "PAPERBANK_RUN": run, "PAPERBANK_CONFIG": cfg["_path"],
           "PATH": f"{Path(sys.executable).parent}{os.pathsep}{os.environ.get('PATH', '')}"}
    cmd = [pi["bin"], "-p", "--no-session", "--mode", "json", "--model", pi["model"], "--thinking", pi["thinking"],
           prompt]
    events: list[dict] = []
    deadline = time.monotonic() + pi["timeout_s"]
    with tempfile.TemporaryDirectory() as work, tempfile.TemporaryFile("w+", encoding="utf-8") as err, log_path.open("w", encoding="utf-8") as log:
        proc = subprocess.Popen(cmd, cwd=work, env=env, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                                stderr=err, text=True, encoding="utf-8", errors="replace", **detached())
        LIVE.add(proc.pid)
        try:
            for line in proc.stdout:
                if time.monotonic() > deadline:
                    raise TimeoutError
                try:
                    event = json.loads(line)
                except json.JSONDecodeError:
                    continue
                if event.get("type") in KEPT_EVENTS:
                    events.append(event)
                    log.write(json.dumps(event, ensure_ascii=False)[:200000] + "\n")
                if event.get("type") == "agent_end":
                    break
            try:
                code = proc.wait(timeout=10)
            except subprocess.TimeoutExpired:
                code = 0 if any(e.get("type") == "agent_end" for e in events) else -1
        except (TimeoutError, subprocess.TimeoutExpired):
            code = -1
        finally:
            if proc.poll() is None:
                kill_group(proc.pid)
                proc.wait()
            LIVE.discard(proc.pid)
        err.seek(0)
        stderr = err.read()[-2000:]
    if code == -1:
        stderr = f"pi timed out after {pi['timeout_s']} s. {stderr}"
    return events, stderr, code


def run_group(store: Store, cfg: dict, policy: dict, paper: str, group: str, prompt: str,
              total: int) -> tuple[dict | None, str, set[int]]:
    reason, delay = "", 15.0
    for attempt in range(1, ATTEMPTS + 1):
        run = f"{time.strftime('%Y%m%dT%H%M%S')}-{uuid.uuid4().hex[:6]}"
        log_path = store.root / "log" / "pi" / f"{paper[:12]}-{group}-{run}.jsonl"
        log_path.parent.mkdir(parents=True, exist_ok=True)
        events, err, code = call_pi(cfg, prompt, run, log_path)
        text = final_text(events)
        if code != 0 or not text:
            retries = [e.get("errorMessage") for e in events if e.get("type") == "auto_retry_start"]
            reason = f"{group}: pi_exit_{code} retries={retries[-1:]} {err.strip()[-200:]}"
            if "429" in err or "Concurrency" in err or retries:
                time.sleep(delay)
                delay *= 2
            continue
        served = pages_served(store, run, paper)
        missing = sorted(set(range(1, total + 1)) - served)
        if missing:
            reason = f"{group}: incomplete_coverage, pages {missing[:20]} never served"
            continue
        answer = parse_json(text)
        if answer is None:
            reason = f"{group}: output is not one JSON object"
            continue
        return answer, "", served | pages_seen_by_pi(events, paper)
    return None, reason, set()


def analyse_one(store: Store, cfg: dict, policy: dict, paper: str) -> dict:
    folder = store.paper_dir(paper)
    record = read_json(folder / "record.json")
    pages = pages_mod.untag((folder / "pages.txt").read_text(encoding="utf-8"))
    references, dois = reference_list(folder)
    started = time.monotonic()
    merged: dict = {"not_found": [], "verification": []}
    served_all: set[int] = set()
    timings = {}
    for group, keys in GROUPS.items():
        t0 = time.monotonic()
        prompt = build_prompt(group, record, len(pages), references, policy)
        answer, reason, served = run_group(store, cfg, policy, paper, group, prompt, len(pages))
        timings[group] = round(time.monotonic() - t0, 1)
        if answer is None:
            store.event(folder, "analysis-parked", reason=reason[:500])
            return {"id": paper, "status": "parked", "reason": reason[:500], "seconds": timings}
        served_all |= served
        for key in keys:
            if key == "verification":
                merged["verification"] += answer.get("verification") or []
            else:
                merged[key] = answer.get(key, [] if key not in ("study_type", "summary_3_sentences",
                                                                 "research_question", "tags") else None)
        merged["not_found"] += [f"{group}:{k}" for k in answer.get("not_found") or []]
    if merged.get("tags") is None:
        merged["tags"] = {}
    if merged.get("research_question") is None:
        merged["research_question"] = {"text": None, "evidence": []}
    if merged.get("summary_3_sentences") is None:
        merged["summary_3_sentences"] = ""
    errors = schema_errors(merged)
    if errors:
        store.event(folder, "analysis-parked", reason=f"schema: {errors[:5]}")
        return {"id": paper, "status": "parked", "reason": f"schema: {errors[:5]}", "seconds": timings}
    analysis, stats = verify(merged, pages, dois, policy)
    header = {"schema": policy["analysis_schema"], "id": paper, "model": cfg["pi"]["model"],
              "thinking": cfg["pi"]["thinking"], "prompt_version": prompt_version(),
              "policy_digest": policy_mod.digest(policy), "created": now(), "total_pages": len(pages),
              "pages_read": sorted(served_all), "seconds": timings, "verification_stats": stats}
    if not folder.is_dir():
        return {"id": paper, "status": "parked", "reason": "paper folder removed during analysis"}
    write_json(folder / "analysis.json", {**header, **analysis})
    store.event(folder, "analysed", stats=stats)
    return {"id": paper, "status": "done", "pages_read": f"{len(served_all)}/{len(pages)}",
            "seconds": round(time.monotonic() - started, 1), "evidence": stats}


def is_stale(analysis: dict, policy: dict) -> bool:
    return analysis.get("prompt_version") != prompt_version() or analysis.get("policy_digest") != policy_mod.digest(policy)


def select(store: Store, mode: str) -> list[str]:
    policy = store.policy()
    out = []
    for paper in store.library_ids():
        folder = store.paper_dir(paper)
        record = read_json(folder / "record.json") or {}
        if record.get("kind") != "paper":
            continue
        analysis = read_json(folder / "analysis.json")
        parked = any('"analysis-parked"' in line for line in (folder / "events.jsonl").read_text(encoding="utf-8").splitlines()[-1:])
        if mode == "pending" and analysis is None and not parked:
            out.append(paper)
        elif mode == "stale" and analysis is not None and is_stale(analysis, policy):
            out.append(paper)
        elif mode == "parked" and analysis is None and parked:
            out.append(paper)
    return out


def stop_children(signum, frame) -> None:
    for pid in list(LIVE):
        kill_group(pid)
    os._exit(128 + signum)


def analyse(store: Store, cfg: dict, papers: list[str], jobs: int) -> list[dict]:
    signal.signal(signal.SIGTERM, stop_children)
    signal.signal(signal.SIGINT, stop_children)
    policy = store.policy()
    with ThreadPoolExecutor(max_workers=max(1, jobs)) as pool:
        results = list(pool.map(lambda p: analyse_one(store, cfg, policy, p), papers))
    for result in results:
        store.log("analyse", result)
    return results
