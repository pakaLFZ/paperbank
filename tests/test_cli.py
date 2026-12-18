import io
import json
import subprocess
import sys
from contextlib import redirect_stdout
from pathlib import Path

import jsonschema
import pytest

from paperbank.cli.main import main
from paperbank.schemas import ENVELOPE

ALPHA = "Alpha Framework Breathing Under Pressure\nA. Alpha\ndoi: 10.1234/alpha"


def run(*argv):
    out = io.StringIO()
    with redirect_stdout(out):
        code = main(list(argv))
    body = json.loads(out.getvalue())
    jsonschema.validate(body, ENVELOPE)
    return code, body


@pytest.fixture
def filled(lib, drop):
    drop("one", [ALPHA, "The CO2 uptake in Al(HCOO)3 is large."])
    drop("two", ["Gamma Linker Rotation Barriers\ndoi: 10.1234/gamma"])
    code, body = run("ingest")
    assert code == 0 and body["data"]["counts"] == {"added": 2}
    return lib


def test_read_side_verbs(filled):
    code, body = run("filter", "--query", '{"year": {"gte": 2020}}', "--json", "title,year")
    assert body["data"]["papers"] == [{"title": "Alpha Framework Breathing Under Pressure", "year": 2020}]
    code, body = run("search", "uptake")
    assert body["data"]["hits"][0]["page"] == 2
    code, body = run("search", "Al(HCOO)3", "--exact")
    assert body["data"]["count"] == 1
    alpha = body["data"]["hits"][0]["id"]
    code, body = run("read", alpha[:8], "--pages", "1-2")
    assert [p["page"] for p in body["data"]["pages"]] == [1, 2] and body["data"]["next"] is None
    code, body = run("cite", alpha[:8], "--as", "bibtex")
    assert body["data"]["text"].startswith("@article{Alpha2020Alpha,")
    code, body = run("refs", alpha[:8])
    assert body["data"]["cites_in_library"] == 1
    code, body = run("tags", "add", alpha[:8], "Host Dynamics")
    assert body["data"]["tags"] == ["host-dynamics"]
    code, body = run("filter", "--query", '{"tags": {"all": ["host-dynamics"]}}')
    assert body["data"]["count"] == 1


def test_refusals_name_the_fix(filled):
    for argv, wanted in ((["show", "zz"], "bad_id"), (["filter", "--query", '{"journal": 1}'], "bad_query"),
                         (["filter", "--query", "{oops"], "bad_json"), (["schema", "nope"], "unknown_schema"),
                         (["review", "discard"], "missing_args"), (["analyse"], "nothing_to_analyse")):
        code, body = run(*argv)
        assert code == 2 and body["error"]["code"] == wanted and body["error"]["fix"]


def test_no_config_refused(tmp_path, monkeypatch):
    monkeypatch.setenv("PAPERBANK_CONFIG", str(tmp_path / "missing.json"))
    monkeypatch.chdir(tmp_path)
    monkeypatch.setenv("HOME", str(tmp_path))
    code, body = run("filter", "--query", "{}")
    assert code == 2 and body["error"]["fix"].startswith("paperbank init")


def test_schema_and_backup(filled, tmp_path):
    for name in ("analysis", "record", "envelope", "query", "policy"):
        code, body = run("schema", name)
        assert code == 0 and "$id" in body["data"]
    code, body = run("backup", "--to", str(tmp_path / "bk"))
    assert body["data"]["written"] == 2
    code, body = run("backup", "--to", str(tmp_path / "bk"))
    assert body["data"]["written"] == 0 and body["data"]["unchanged"] == 2


def test_every_verb_exits_with_stdin_closed(filled):
    for argv in (["doctor"], ["tags", "list"], ["review", "list"], ["reindex"], ["filter", "--query", "{}"]):
        done = subprocess.run([sys.executable, "-m", "paperbank.cli.main", *argv], stdin=subprocess.DEVNULL,
                              capture_output=True, text=True, timeout=120)
        jsonschema.validate(json.loads(done.stdout), ENVELOPE)


def test_review_resolve_without_doi_files_a_manual(lib, drop):
    drop("manual", ["Wavefunction Analyzer\nSoftware Manual\nTian Lu", "Independent gradient model (IGM) analysis"])
    code, body = run("ingest")
    [item] = body["data"]["results"]
    assert item["reason"] == "no_doi_found"
    short = item["id"][:10]
    code, body = run("review", "resolve", short, "--no-doi", "--author", "Tian Lu")
    assert code == 2 and body["error"]["code"] == "missing_args" and "--title" in body["error"]["missing"]
    assert "--no-doi" in body["error"]["fix"]
    code, body = run("review", "resolve", short, "--no-doi", "--doi", "10.1234/alpha")
    assert code == 2 and body["error"]["code"] == "conflicting_args"
    code, body = run("review", "resolve", short, "--no-doi", "--title", "Multiwfn Manual", "--author", "Tian Lu",
                     "--year", "2026", "--kind", "manual", "--version", "2026.11.3", "--url", "http://sobereva.com/multiwfn/")
    assert code == 0 and body["data"]["by_name"] == f"Lu_2026_Manual_Multiwfn-Manual_{item['id'][:8]}.pdf"
    assert not lib.review_dir(item["id"]).exists() and (lib.root / "by-name" / body["data"]["by_name"]).exists()
    code, body = run("show", short)
    csl = body["data"]["record"]["csl"]
    assert body["data"]["location"] == "library" and body["data"]["record"]["resolution"]["method"] == "stated-no-doi"
    assert csl["type"] == "document" and csl["genre"] == "Manual" and csl["version"] == "2026.11.3"
    assert csl["author"] == [{"family": "Lu", "given": "Tian"}] and "DOI" not in csl and csl["id"] == item["id"]
    code, body = run("search", "IGM analysis")
    assert body["data"]["hits"][0]["id"] == item["id"] and body["data"]["hits"][0]["page"] == 2
    code, body = run("filter", "--query", '{"doi": null, "type": "document"}', "--json", "id")
    assert body["data"]["papers"] == [{"id": item["id"]}]
    code, body = run("cite", short, "--as", "bibtex")
    assert body["data"]["text"].startswith("@manual{Lu2026Multiwfn,") and "version = {2026.11.3}" in body["data"]["text"]


def test_reopened_paper_refiled_without_doi_keeps_its_history(filled):
    code, body = run("filter", "--query", '{"doi": "10.1234/alpha"}', "--json", "id")
    alpha = body["data"]["papers"][0]["id"]
    code, body = run("review", "reopen", alpha[:10])
    assert "--no-doi" in body["data"]["next_without_doi"]
    code, body = run("review", "resolve", alpha[:10], "--no-doi", "--title", "Alpha Thesis", "--author", "Alpha, A.",
                     "--year", "2021", "--kind", "thesis", "--publisher", "University A")
    folder = filled.paper_dir(alpha)
    assert code == 0 and not (folder / "crossref.json").exists()
    actions = [json.loads(line)["action"] for line in (folder / "events.jsonl").read_text().splitlines()]
    assert actions == ["added", "reopened", "filed-without-doi"]
    code, body = run("filter", "--query", '{"doi": "10.1234/alpha"}')
    assert body["data"]["count"] == 0
    code, body = run("show", alpha[:10])
    assert body["data"]["record"]["csl"]["type"] == "thesis"
    assert body["data"]["record"]["resolution"]["review_reason"]["previous_doi"] == "10.1234/alpha"


def test_web_app_is_built_into_the_package():
    web = Path(__file__).resolve().parent.parent / "src" / "paperbank" / "web"
    assert (web / "index.html").is_file(), "cd web && pnpm install && pnpm build"
    assert list((web / "assets").glob("index-*.js")), "cd web && pnpm install && pnpm build"


def test_source_files_stay_under_500_lines():
    src = Path(__file__).resolve().parents[1]
    banned = {"utils.py", "helpers.py", "misc.py", "common.py", "core.py"}
    for path in list(src.glob("src/**/*.py")) + list(src.glob("tests/*.py")):
        assert len(path.read_text(encoding="utf-8").splitlines()) < 500, path
        assert path.name not in banned, path
