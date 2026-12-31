"""`paperbank request watch`: an agent is told as each requested paper is filed, before its analysis."""
import json
import threading

import pytest

from paperbank import config
from paperbank.cli import requests
from paperbank.ingest import Ingest
from paperbank.refusal import Refusal
from paperbank.store import write_json

ALPHA = "Alpha Framework Breathing Under Pressure\ndoi: 10.1234/alpha"
GAMMA = "Gamma Linker Rotation Barriers\ndoi: 10.1234/gamma"


def ask(lib, batch, *dois):
    papers = []
    for doi in dois:
        papers.append({"openalex": f"W-{doi}", "doi": doi, "title": f"Title of {doi}", "year": 2020, "reason": None, "added": "now"})
    (lib.root / "requests").mkdir(exist_ok=True)
    write_json(lib.root / "requests" / f"{batch}.json", {"batch": batch, "created": "now", "note": None, "papers": papers})


def file_papers(lib):
    Ingest(lib, config.load()).run()


def lines(capsys):
    printed = []
    for line in capsys.readouterr().out.splitlines():
        printed.append(json.loads(line))
    return printed


@pytest.fixture(autouse=True)
def quick(monkeypatch):
    monkeypatch.setattr(requests, "WATCH_EVERY_S", 0.05)


def test_a_paper_filed_during_the_watch_is_told_unanalysed_and_fills_the_batch(lib, drop, capsys):
    ask(lib, "two", "10.1234/alpha", "10.1234/gamma")
    drop("a", [ALPHA, "second page"])
    file_papers(lib)
    drop("g", [GAMMA])
    later = threading.Timer(0.5, file_papers, [lib])
    later.start()
    done = requests.watch(lib, "two", None)
    later.join()
    first, second = lines(capsys)
    assert (first["doi"], first["pending"]) == ("10.1234/alpha", 1) and first["read"].endswith("--pages 1-2")
    assert (second["doi"], second["pending"]) == ("10.1234/gamma", 0)
    assert not (lib.paper_dir(second["paper"]) / "analysis.json").exists()
    assert done["ended"] == "filled" and done["batches"][0]["missing"] == []


def test_settle_ends_a_batch_that_came_in_part(lib, drop, capsys):
    ask(lib, "part", "10.1234/alpha", "10.1234/never")
    ask(lib, "other", "10.1234/elsewhere")
    drop("a", [ALPHA])
    later = threading.Timer(0.5, file_papers, [lib])
    later.start()
    done = requests.watch(lib, None, 0.3)
    later.join()
    assert [line["batch"] for line in lines(capsys)] == ["part"]
    [batch] = done["batches"]
    assert done["ended"] == "settled" and [paper["doi"] for paper in batch["missing"]] == ["10.1234/never"]


def test_a_work_without_a_doi_is_not_waited_for(lib):
    ask(lib, "undated", None)
    done = requests.watch(lib, "undated", None)
    assert done["ended"] == "filled" and done["batches"][0]["pending"] == 1


def test_an_unknown_batch_is_refused(lib):
    with pytest.raises(Refusal) as refused:
        requests.watch(lib, "nope", None)
    assert refused.value.code == "unknown_batch"
