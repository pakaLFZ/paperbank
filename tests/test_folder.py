"""Hand-made topic folders: filed by an agent (CLI, MCP) or the reader (HTTP), first on the Topics page, the rest sorted automatically."""

import json

import pytest

from paperbank import filing, topics, transfer
from paperbank.cli import mcp
from paperbank.notes import routes
from paperbank.notes.db import Notes
from paperbank.refusal import Refusal
from test_cli import run
from test_notes import filled, http  # noqa: F401

DOCS = [{"id": name, "title": name, "year": year} for name, year in (("a", 2001), ("b", 2003), ("c", 2002))]


@pytest.fixture
def two(lib, drop):
    drop("one", ["Alpha Framework Breathing Under Pressure\ndoi:10.1234/alpha"])
    drop("two", ["Gamma Linker Rotation Barriers\ndoi:10.1234/gamma"])
    run("ingest")
    ids = lib.library_ids()
    assert len(ids) == 2
    return ids


def test_a_tree_of_any_depth_with_papers_at_any_level():
    tree = filing.tree({"a": "Batteries/Cathodes/NMC", "b": "batteries", "c": "Batteries/Cathodes/nmc", "gone": "Empty"}, DOCS)
    assert filing.paths(tree) == ["Batteries", "Batteries/Cathodes", "Batteries/Cathodes/NMC"]
    assert tree[0]["papers"] == ["b"] and tree[0]["folders"][0]["folders"][0]["papers"] == ["c", "a"]


def test_keys_differ_in_any_script_and_not_by_case():
    assert filing.folder_key("电池") != filing.folder_key("综述")
    assert filing.folder_key("MOF") == filing.folder_key("mof")


def test_an_empty_folder_stands_and_a_number_is_its_key():
    tree = filing.tree({"a": "B/C"}, DOCS, [(4, "Empty"), (7, "B"), (9, "B/C")])
    assert [folder["key"] for folder in tree] == ["filed-4", "filed-7"] and tree[0]["papers"] == []
    assert tree[1]["folders"][0]["key"] == "filed-9" and tree[1]["folders"][0]["papers"] == ["a"]


def test_filed_papers_leave_the_automatic_folders_and_nothing_else_moves():
    auto = [{"key": "x", "label": "X", "papers": [], "folders": [{"key": "x/y", "label": "Y", "papers": ["a"], "folders": []}]},
            {"key": "z", "label": "Z", "papers": ["b", "c"], "folders": []}]
    assert filing.without(auto, ["a", "b"]) == [{"key": "z", "label": "Z", "papers": ["c"], "folders": []}]


def test_an_automatic_folder_named_like_an_own_one_says_so():
    own = [{"key": "filed-1", "label": "Gas", "path": "Gas", "papers": [], "folders": []}]
    auto = [{"key": "gas", "label": "gas", "papers": ["a"], "folders": []}, {"key": "x", "label": "X", "papers": ["b"], "folders": []}]
    assert [folder["label"] for folder in filing.told_apart(auto, own)] == ["gas (automatic)", "X"]


def test_a_folder_does_not_hold_one_whose_name_only_starts_alike():
    assert filing.within("MOF/CO2", "mof") and not filing.within("MOFs", "MOF")
    assert filing.moved("A/B/C", "a/b", "X") == "X/C"


@pytest.mark.parametrize("wanted", [["a"], {"A": "id"}, {"A": [1]}, {"A//B": ["id"]}, {"": ["id"]}])
def test_an_untidy_tree_is_refused(wanted):
    with pytest.raises(Refusal):
        filing.placements(wanted)


def test_a_few_unfiled_papers_are_still_sorted():
    for count in (1, 2, 3):
        docs = [{**doc, "text": "", "tags": []} for doc in DOCS[:count]]
        assert sum(len(folder["papers"]) for folder in topics.folders(docs)) == count


def test_an_agent_files_renames_and_removes(two):
    one, other = two
    code, out = run("folder", "file", "Batteries/Cathodes", one[:8])
    assert code == 0 and out["data"]["papers"] == [one]
    code, out = run("folder", "list")
    assert [each["id"] for each in out["data"]["unfiled"]] == [other]
    code, out = run("topics")
    first = out["data"]["folders"][0]
    assert first["path"] == "Batteries" and first["folders"][0]["papers"][0]["id"] == one
    rest = [paper["id"] for folder in out["data"]["folders"][1:] for paper in folder["papers"]]
    assert rest == [other] and "path" not in out["data"]["folders"][1]
    code, out = run("folder", "rename", "batteries", "Energy/Batteries")
    assert code == 0 and out["data"]["papers"] == 1
    code, out = run("folder", "list")
    assert out["data"]["folders"][0]["folders"][0]["folders"][0]["path"] == "Energy/Batteries/Cathodes"
    code, out = run("folder", "make", "Later")
    code, out = run("folder", "remove", "Energy")
    assert code == 0 and "undo" not in out["data"]
    code, out = run("folder", "list")
    assert [folder["label"] for folder in out["data"]["folders"]] == ["Later"] and len(out["data"]["unfiled"]) == 2


def test_papers_of_a_removed_folder_go_to_the_one_above(two):
    one, other = two
    run("folder", "apply", json.dumps({"A": {"B": {"C": [one]}, "D": [other]}}))
    code, out = run("folder", "remove", "A/B")
    assert out["data"]["now_in"] == "A"
    code, out = run("folder", "list")
    assert [paper["id"] for paper in out["data"]["folders"][0]["papers"]] == [one]
    assert [folder["label"] for folder in out["data"]["folders"][0]["folders"]] == ["D"] and out["data"]["unfiled"] == []


def test_apply_files_all_or_nothing_and_replace_starts_over(two):
    one, other = two
    code, out = run("folder", "apply", json.dumps({"A": {"": [one[:8]], "B": [other[:8]]}}))
    assert code == 0 and out["data"]["unfiled"] == [] and out["data"]["folders"][0]["papers"][0]["id"] == one
    code, out = run("folder", "apply", json.dumps({"C": [one, "f" * 12]}), "--replace")
    assert code == 2 and out["error"]["code"] == "unknown_id"
    code, out = run("folder", "apply", json.dumps({"C": [one], "D": [one]}))
    assert code == 2 and out["error"]["code"] == "filed_twice"
    code, out = run("folder", "list")
    assert [folder["label"] for folder in out["data"]["folders"]] == ["A"]
    code, out = run("folder", "apply", json.dumps({"C": [one]}), "--replace")
    assert [folder["label"] for folder in out["data"]["folders"]] == ["C"] and len(out["data"]["unfiled"]) == 1


def test_refusals_name_the_fix(two):
    for argv, code_named in ((("rename", "None", "Such"), "unknown_folder"), (("file", "A"), "bad_arguments"),
                             (("file", "A//B", two[0]), "bad_folder"), (("list", "--replace"), "bad_arguments")):
        code, out = run("folder", *argv)
        assert code == 2 and out["error"]["code"] == code_named and out["error"]["fix"].startswith("paperbank folder")


def test_the_reader_files_and_the_page_is_told(http, filled, capsys):
    paper = filled.library_ids()[0]
    code, out = http("POST", "/api/folders", {"file": {paper[:10]: "电池/正极"}})
    assert code == 200 and out["undo"] == {"file": {paper: ""}, "make": {}, "drop": ["电池", "电池/正极"]}
    code, out = http("GET", f"/api/folders?paper={paper}")
    assert out == {"folders": ["电池", "电池/正极"], "folder": "电池/正极"}
    code, shown = http("GET", "/api/topics")
    assert shown["folders"][0]["folders"][0]["papers"] == [paper] and len(shown["folders"]) == 1
    code, out = http("PATCH", "/api/folders", {"folder": "电池", "to": "Batteries"})
    assert out["folder"] == "Batteries"
    code, renamed = http("GET", "/api/topics")
    assert renamed["folders"][0]["key"] == shown["folders"][0]["key"]
    code, out = http("DELETE", "/api/folders?folder=Batteries")
    assert code == 200
    code, out = http("GET", f"/api/folders?paper={paper}")
    assert out == {"folders": [], "folder": None}
    notes = Notes(filled.root / "notes")
    assert [event["kind"] for event in notes.events()].count("folders") == 3
    notes.close()
    run("notes", "watch", "--once", "--after", "0")


def test_every_edit_can_be_taken_back(http, filled):
    paper = filled.library_ids()[0]

    def shelf():
        return http("GET", "/api/topics")[1]["folders"]

    http("POST", "/api/folders", {"make": {"Empty": None}, "file": {paper: "A/B"}})
    before = shelf()
    assert [folder["label"] for folder in before] == ["Empty", "A"]
    for method, path, body in (("PATCH", "/api/folders", {"folder": "A", "to": "Empty/Deep"}),
                               ("PATCH", "/api/folders", {"folder": "a", "to": "a"}),
                               ("DELETE", "/api/folders?folder=A", None),
                               ("POST", "/api/folders", {"file": {paper: "New/Place"}, "make": {"Other": None}, "drop": ["Empty"]})):
        code, out = http(method, path, body)
        assert code == 200 and shelf() != before, (method, body)
        code, _ = http("POST", "/api/folders", out["undo"])
        assert code == 200 and shelf() == before, (method, body)


@pytest.mark.parametrize("body", [{"file": []}, {"make": ["A"]}, {"make": {"A": "1"}}, {"drop": "A"}, {"make": {"A//B": None}}])
def test_an_untidy_edit_is_refused(http, body):
    code, out = http("POST", "/api/folders", body)
    assert code == 400 and out["error"]["fix"].startswith("POST /api/folders")


def test_an_mcp_agent_classifies_the_library(filled):
    paper = filled.library_ids()[0]
    answer = mcp.call("folder_apply", {"tree": {"综述": [paper]}})
    assert not answer["isError"], answer
    assert json.loads(answer["content"][0]["text"])["data"]["folders"][0]["label"] == "综述"
    assert mcp.call("folder_apply", {})["isError"]


def test_a_copied_paper_keeps_its_folder(filled, tmp_path):
    from paperbank.store import Store

    paper = filled.library_ids()[0]
    run("folder", "file", "Batteries", paper)
    notes = routes.notes_for(filled)
    data = transfer.export_bundle(filled, notes, [paper], routes.files_root(filled))
    notes.close()
    other = Store(tmp_path / "other")
    other.init()
    there = routes.notes_for(other)
    transfer.import_bundle(other, there, routes.files_root(other), data)
    assert [row["folder"] for row in there.conn.execute("SELECT folder FROM filed")] == ["Batteries"]
    there.close()
