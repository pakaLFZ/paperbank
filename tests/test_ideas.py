import io
import json
from contextlib import redirect_stdout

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
def paper(lib, drop):
    drop("one", [ALPHA, "Guest molecules lower the linker rotation barrier in this framework."])
    code, body = run("ingest")
    return body["data"]["results"][0]["id"]


def test_gap_idea_update_list_and_history(paper, tmp_path):
    assert run("ideas", "gap", "add", "--query", '{"id": "G1", "text": "Why guests ease host motion"}')[0] == 0
    idea = {"id": "I01-guest-ease", "title": "Guests ease rotation", "thesis": "A guest lowers the linker rotation barrier.",
            "gaps": ["G1"], "based_on": [{"paper": paper[:8], "pages": [2], "note": "lower barrier"},
                                         {"doi": "https://doi.org/10.1002/Chem.201900585"}]}
    code, body = run("ideas", "add", "--query", json.dumps(idea))
    assert code == 0 and body["data"]["based_on"][0]["paper"] == paper
    assert body["data"]["based_on"][1]["doi"] == "10.1002/chem.201900585"
    code, body = run("ideas", "add", "--query", json.dumps(idea))
    assert body["error"]["code"] == "idea_exists"
    folder = tmp_path / "validation" / "I01"
    code, body = run("ideas", "update", "I01", "--query", json.dumps({"validation": {"status": "sound", "folder": str(folder)}}))
    assert body["error"]["code"] == "missing_folder"
    folder.mkdir(parents=True)
    code, body = run("ideas", "update", "I01", "--event", "validated", "--query",
                     json.dumps({"validation": {"status": "revised", "folder": str(folder), "note": "rule restated"},
                                 "outcome": "mixed"}))
    assert body["data"]["validation"]["folder"] == str(folder) and body["data"]["history"][-1]["event"] == "validated"
    code, body = run("ideas", "list", "--query", '{"validation": "revised", "gap": "G1"}')
    assert body["data"]["count"] == 1 and body["data"]["ideas"][0]["validation_folder"] == str(folder)
    assert run("ideas", "list", "--query", '{"paper": "' + paper[:6] + '"}')[1]["data"]["count"] == 1


def test_refusals(paper):
    code, body = run("ideas", "add", "--query", '{"id": "x1", "title": "t", "thesis": "s", "gaps": ["G9"]}')
    assert body["error"]["code"] == "unknown_gap"
    code, body = run("ideas", "add", "--query", '{"id": "x1", "title": "t", "thesis": "s", "based_on": [{"paper": "ffff"}]}')
    assert body["error"]["code"] == "unknown_id"
    code, body = run("ideas", "add", "--query", '{"id": "x1", "title": "t", "thesis": "s", "stage": "dreaming"}')
    assert body["error"]["code"] == "bad_idea"
    code, body = run("ideas", "show", "nope")
    assert body["error"]["code"] == "unknown_idea"


def test_novelty_retrieves_library_pages(paper):
    run("ideas", "add", "--query", json.dumps({"id": "I02", "title": "Linker rotation", "thesis": "guest lowers rotation barrier"}))
    code, body = run("ideas", "novelty", "I02")
    assert code == 0 and body["data"]["hits"][0]["id"] == paper and body["data"]["hits"][0]["page"] == 2
    assert run("ideas", "show", "I02")[1]["data"]["novelty"]["retrieved"]


def test_relations_dedupe(paper):
    rel = {"from": {"doi": "10.1002/chem.201900585"}, "to": {"paper": paper[:8]}, "type": "contradicts", "evidence": "sign"}
    assert run("ideas", "relate", "--query", json.dumps(rel))[1]["data"]["new"] is True
    assert run("ideas", "relate", "--query", json.dumps(rel))[1]["data"]["new"] is False
    assert len(run("ideas", "relations")[1]["data"]["relations"]) == 1


def test_import_wiki(paper, tmp_path):
    wiki = tmp_path / "wiki"
    (wiki / "ideas").mkdir(parents=True)
    (wiki / "papers").mkdir()
    (wiki / "gap_map.md").write_text("# Gap Map\n\n- **G3** Guests ease motion\n")
    (wiki / "papers" / "alpha.md").write_text(f'---\ntype: paper\nnode_id: paper:alpha\ntags: ["pb:{paper[:8]}"]\n---\n## One-line thesis\nAlpha thesis.\n')
    (wiki / "ideas" / "i01.md").write_text('---\ntype: idea\nnode_id: idea:i01-x\ntitle: "Idea X"\nstage: proposed\noutcome: pending\n'
                                          'based_on: ["paper:alpha"]\ntarget_gaps: ["gap:G3"]\ntags: ["alf"]\n---\n\n# Idea X\n\n'
                                          'One-line description.\n\n## Thesis\nThe thesis.\n\n## Key risks\nRisky.\n')
    code, body = run("ideas", "import-wiki", str(wiki))
    assert body["data"] == {"gaps": 1, "ideas": 1, "skipped": []}
    idea = run("ideas", "show", "i01-x")[1]["data"]
    assert idea["description"] == "One-line description." and idea["based_on"][0] == {"paper": paper, "note": "Alpha thesis."}
    assert idea["gaps"] == ["G3"] and idea["risks"] == "Risky."
