"""The runner against a fake pi that reads pages through paperbank and answers per field group."""

import json
import os
import stat
import sys

import pytest

from paperbank.analyse import runner
from paperbank.cli.library import open_store
from paperbank.ingest import Ingest
from paperbank.store import read_json

FAKE_PI = r'''#!PYTHON
import json, os, re, subprocess, sys
prompt = sys.argv[-1]
mode = os.environ.get("FAKE_PI_MODE", "ok")
pid = re.search(r"Paper id: (\w+)", prompt).group(1)
total = int(re.search(r"Total pages: (\d+)", prompt).group(1))
keys = re.search(r"Keys: (.*), not_found\.", prompt).group(1).split(", ")
bin_ = re.search(r"^\s+(\S+) read ", prompt, re.M).group(1)
spec = f"1-{total}" if mode != "skip_page" else "1-1"
while spec:
    out = json.loads(subprocess.run([bin_, "read", pid, "--pages", spec], capture_output=True, text=True).stdout)
    print(json.dumps({"type": "tool_execution_end", "result": out}))
    spec = out["data"]["next"] if mode != "skip_page" else None
answer = {"not_found": []}
ev = [{"page": 2, "quote": "The CO2 uptake in Al(HCOO)3 is 3.2 mmol"}]
for key in keys:
    answer[key] = {
        "study_type": "experimental", "summary_3_sentences": "a. b. c.",
        "research_question": {"text": "q", "evidence": ev},
        "tags": {"controlled": ["mof"], "proposed_new": ["formate"]},
        "claims": [{"text": "uptake", "kind": "headline", "evidence": ev}],
        "measurements": [{"quantity": "CO2 uptake", "value": "3.2", "unit": "mmol/g", "evidence": ev}],
        "verification": [{"item": "claims[0]", "answer": "yes"}],
    }.get(key, [])
text = json.dumps(answer) if mode != "bad_json" else "I could not do it"
print(json.dumps({"type": "agent_end", "messages": [{"role": "assistant", "content": [{"type": "text", "text": text}]}]}))
'''


@pytest.fixture
def one_paper(lib, drop, tmp_path, monkeypatch):
    drop("one", ["Alpha Framework Breathing Under Pressure\nA. Alpha\ndoi: 10.1234/alpha",
                 "The CO2 uptake in Al(HCOO)3 is 3.2 mmol per gram."])
    cfg, store = open_store()
    with store.lock():
        [result] = Ingest(store, cfg).run()
    fake = tmp_path / "pi"
    fake.write_text(FAKE_PI.replace("#!PYTHON", f"#!{sys.executable}"))
    fake.chmod(fake.stat().st_mode | stat.S_IEXEC)
    cfg_path = os.environ["PAPERBANK_CONFIG"]
    data = json.loads(open(cfg_path).read())
    data["pi"] = {"bin": str(fake), "timeout_s": 120}
    open(cfg_path, "w").write(json.dumps(data))
    monkeypatch.setattr(runner, "ATTEMPTS", 1)
    return result["id"]


def run_analyse(paper):
    cfg, store = open_store()
    return runner.analyse(store, cfg, [paper], 1)[0], store


@pytest.mark.skipif(os.name == "nt", reason="the fake program is a shell script")
def test_analysis_written_and_verified(one_paper, monkeypatch):
    monkeypatch.setenv("FAKE_PI_MODE", "ok")
    result, store = run_analyse(one_paper)
    assert result["status"] == "done" and result["pages_read"] == "2/2"
    analysis = read_json(store.paper_dir(one_paper) / "analysis.json")
    assert analysis["measurements"][0]["evidence"][0]["verified"] is True
    assert analysis["tags"] == {"controlled": ["mof"], "proposed_new": ["formate"]}
    assert runner.select(store, "pending") == [] and runner.select(store, "stale") == []


@pytest.mark.skipif(os.name == "nt", reason="the fake program is a shell script")
def test_incomplete_coverage_is_parked(one_paper, monkeypatch):
    monkeypatch.setenv("FAKE_PI_MODE", "skip_page")
    result, store = run_analyse(one_paper)
    assert result["status"] == "parked" and "incomplete_coverage" in result["reason"]
    assert not (store.paper_dir(one_paper) / "analysis.json").exists()
    assert runner.select(store, "parked") == [one_paper]


@pytest.mark.skipif(os.name == "nt", reason="the fake program is a shell script")
def test_non_json_answer_is_parked(one_paper, monkeypatch):
    monkeypatch.setenv("FAKE_PI_MODE", "bad_json")
    result, _ = run_analyse(one_paper)
    assert result["status"] == "parked" and "not one JSON object" in result["reason"]
