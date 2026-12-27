"""The Links map: links found by the registry's lists and in the text, made or hidden by hand (HTTP, CLI, MCP), and their clusters."""

import json

import pytest

from paperbank import clusters, index, linking
from paperbank.cli import mcp
from paperbank.notes import links, routes
from paperbank.refusal import Refusal
from conftest import REGISTRY
from test_cli import run
from test_notes import filled, http  # noqa: F401

FLEXIBLE = {"id": "flex", "title": "Flexible metal–organic frameworks", "authors": "A. Schneemann; V. Bon", "year": 2014, "doi": "10.1039/c4cs00101j"}
LONG = {"id": "long", "title": "Active learning strategies for atomic cluster expansion models of materials", "authors": "Y. Lysogorskiy", "year": 2023, "doi": None}
CITING = {"id": "me", "title": "A study of several other things entirely", "authors": "B. Me", "year": 2024, "doi": None}


def cited(pages, own=CITING, others=(FLEXIBLE, LONG)):
    begins = linking.anchors([linking.target(each) for each in (*others, own)])
    return linking.mentions(linking.target(own), *linking.body(pages), begins)


def test_a_doi_or_a_title_with_its_author_or_year_is_a_citation():
    entry = "[7] Y. Lysogorskiy et al., Active learning strategies for atomic clus-\nter expansion models of materials, Phys. Rev."
    assert cited(["cover", "text", entry]) == {"long": 3}
    assert cited(["cover", "see https://doi.org/10.1039/C4CS00101J."]) == {"flex": 2}


def test_a_short_title_needs_author_and_year_since_it_is_also_a_phrase():
    assert cited(["cover", "We review flexible metal-organic frameworks, known since 2014."]) == {}
    assert cited(["cover", "A. Schneemann, Flexible metal-organic frameworks, Chem. Soc. Rev. 2014"]) == {"flex": 2}


def test_the_cover_later_papers_and_copies_of_the_same_work_are_left_out():
    entry = "A. Schneemann, Flexible metal-organic frameworks, Chem. Soc. Rev. 2014"
    assert cited([entry, "text"]) == {}
    assert cited(["cover", entry], {**CITING, "year": 2012}) == {}
    assert cited(["cover", entry], {**FLEXIBLE, "id": "copy", "doi": None}) == {}


def test_a_doi_that_begins_another_is_not_taken_for_it():
    short, longer = {**FLEXIBLE, "id": "s", "doi": "10.1000/abcdefgh1"}, {**LONG, "id": "l", "doi": "10.1000/abcdefgh12"}
    assert cited(["cover", "doi 10.1000/abcdefgh12"], others=(short, longer)) == {"l": 2}


def test_searching_for_few_or_for_many_finds_the_same(monkeypatch):
    pages = ["cover", "10.1039/c4cs00101j", "Y. Lysogorskiy, Active learning strategies for atomic cluster expansion models of materials"]
    few = cited(pages)
    monkeypatch.setattr(linking, "FEW", 0)
    assert cited(pages) == few == {"flex": 2, "long": 3}


def test_what_was_said_by_hand_joins_labels_and_hides():
    said = [{"from": "a", "to": "b", "shown": True, "label": "basis", "author": "user"}, {"from": "a", "to": "c", "shown": False, "label": "", "author": "user"},
            {"from": "c", "to": "a", "shown": True, "label": "", "author": "agent"}]
    shown, hidden = linking.joined({("a", "b")}, {("a", "b"): 9, ("a", "c"): 4, ("a", "gone"): 1}, said, {"a", "b", "c"})
    assert [(each["from"], each["to"], each["by"], each["label"]) for each in shown] == [("a", "b", "list", "basis"), ("c", "a", "hand", "")]
    assert shown[0]["page"] == 9 and [(each["to"], each["by"]) for each in hidden] == [("c", "text")]


def test_clusters_are_the_papers_that_link_among_themselves():
    def ring(names):
        return [(a, b) for a in names for b in names if a < b]
    links_of = ring("abcd") + ring("vwxyz") + [("a", "z")]
    assert clusters.groups(links_of) == [list("vwxyz"), list("abcd")]
    assert clusters.groups(links_of[::-1]) == clusters.groups(links_of) and clusters.groups([]) == []


@pytest.fixture
def two(lib, drop):
    """alpha's registry record lists gamma; gamma's text cites a third paper that is filed later."""
    drop("one", ["Alpha Framework Breathing Under Pressure\ndoi:10.1234/alpha"])
    drop("two", ["Gamma Linker Rotation Barriers\ndoi:10.1234/gamma"])
    run("ingest")
    by = {}
    conn = index.connect(lib.index_path, readonly=True)
    for row in conn.execute("SELECT id, doi FROM papers"):
        by[row["doi"].rsplit("/", 1)[1]] = row["id"]
    conn.close()
    return by


def test_the_command_lists_adds_hides_and_restores(two):
    alpha, gamma = two["alpha"], two["gamma"]
    found = run("links", "list")[1]["data"]
    assert [(link["from"], link["to"], link["by"]) for link in found["links"]] == [(alpha, gamma, "list")] and found["unlinked"] == []
    undo = run("links", "remove", alpha[:8], gamma[:8])[1]["data"]["undo"]
    after = run("links", "list")[1]["data"]
    assert after["links"] == [] and len(after["hidden"]) == 1 and len(after["unlinked"]) == 2
    run("links", "apply", json.dumps(undo))
    assert len(run("links", "list")[1]["data"]["links"]) == 1
    run("links", "add", gamma, alpha, "--label", "same  method")
    one = run("links", "list", gamma[:8])[1]["data"]
    assert one["cites"][0]["label"] == "same method" and one["cites"][0]["by"] == "hand" and len(one["cited_by"]) == 1
    run("links", "remove", gamma, alpha)
    assert run("links", "list", gamma)[1]["data"]["cites"] == [] and run("links", "list")[1]["data"]["hidden"] == []


def test_a_paper_is_placed_and_freed(two):
    run("links", "place", two["alpha"], "-20", "30.5")
    assert run("links", "list")[1]["data"]["places"] == {two["alpha"]: [-20.0, 30.5]}
    run("links", "free", two["alpha"])
    assert run("links", "list")[1]["data"]["places"] == {}


def test_every_edit_is_taken_back_exactly(lib, two):
    alpha, gamma = two["alpha"], two["gamma"]
    notes, conn = routes.notes_for(lib), index.connect(lib.index_path, readonly=True)
    edits = [{"link": [{"from": alpha, "to": gamma, "label": "x"}], "place": {alpha: [1, 2]}}, {"cut": [{"from": alpha, "to": gamma}], "place": {alpha: [5, 5], gamma: [0, 0]}},
             {"link": [{"from": gamma, "to": alpha}]}, {"clear": [{"from": alpha, "to": gamma}], "place": {alpha: None}}]
    states, undos = [links.shown(conn, notes)], []
    for each in edits:
        undos.append(links.edit(conn, notes, each, "user"))
        states.append(links.shown(conn, notes))
        assert states[-1] != states[-2]
    for undo, before in zip(reversed(undos), reversed(states[:-1])):
        links.edit(conn, notes, undo["undo"] if "undo" in undo else undo, "user")
        assert links.shown(conn, notes) == before
    assert [event["kind"] for event in notes.events() if event["kind"] != "library"] == ["links"] * 8


def test_a_missing_work_is_told_by_whichever_list_tells_most():
    said = [linking.cited_work(each) for each in ({"DOI": "10.1/PBE", "author": "Perdew", "year": "1996a"}, {"DOI": "10.1/pbe", "article-title": "Generalized <i>gradient</i>", "year": "1996"},
                                                  {"DOI": "10.1/one", "article-title": "Cited once"}, {"DOI": "10.1/copy", "article-title": "Flexible metal-organic frameworks"}, {"DOI": "10.1039/C4CS00101J"})]
    cited_by = [{"id": paper, **work} for paper, work in zip("ababa", said)]
    works = linking.missing(cited_by, [linking.target(FLEXIBLE)])
    assert [(work["doi"], work["cited_by"]) for work in works] == [("10.1/pbe", ["a", "b"]), ("10.1/one", ["a"])]
    assert (works[0]["title"], works[0]["author"], works[0]["year"]) == ("Generalized gradient", "Perdew", 1996)
    assert [work["doi"] for work in linking.missing(cited_by, [], "b")] == ["10.1/pbe", "10.1/copy"]
    assert linking.cited_work({"unstructured": "no DOI"}) is None


def test_what_the_library_lacks_by_command_and_page(lib, drop, monkeypatch):
    listed = {**REGISTRY["10.1234/alpha"], "reference": [{"DOI": "10.1234/gamma"}, {"DOI": "10.9/far", "author": "Far", "year": "2001"}]}
    monkeypatch.setitem(REGISTRY, "10.1234/alpha", listed)
    drop("one", ["Alpha Framework Breathing Under Pressure\ndoi:10.1234/alpha"])
    run("ingest")
    paper = lib.library_ids()[0]
    works = run("links", "missing")[1]["data"]["works"]
    assert [work["doi"] for work in works] == ["10.1234/gamma", "10.9/far"] and works[1]["author"] == "Far" and works[0]["cited_by"] == [paper]
    drop("two", ["Gamma Linker Rotation Barriers\ndoi:10.1234/gamma"])
    run("ingest")
    assert [work["doi"] for work in run("links", "missing", paper, "--limit", "5")[1]["data"]["works"]] == ["10.9/far"]


@pytest.mark.parametrize("body", [{}, [], {"links": []}, {"link": [{"from": "x"}]}, {"place": []}])
def test_a_wrong_edit_is_refused_with_an_example(lib, two, body):
    with pytest.raises(Refusal) as refused:
        links.edit(index.connect(lib.index_path, readonly=True), routes.notes_for(lib), body, "user")
    assert "paperbank links apply" in refused.value.as_dict()["fix"]


def test_refusals_name_their_fix(two):
    alpha = two["alpha"]
    for given in (["add", alpha, alpha], ["add", alpha], ["place", alpha, "left", "0"], ["place", alpha, "nan", "0"], ["remove", alpha, two["gamma"], "--label", "x"]):
        code, answer = run("links", *given)
        assert code == 2 and answer["error"]["fix"].startswith("paperbank links")


def test_a_paper_filed_later_is_linked_from_those_that_cite_it(lib, two):
    conn = index.connect(lib.index_path)
    with conn:
        conn.execute("DELETE FROM reftext WHERE id = ?", (two["gamma"],))
        conn.execute("DELETE FROM refs")
        conn.execute("INSERT INTO pages_fts VALUES (?, 2, 'as shown in doi:10.1234/ALPHA')", (two["gamma"],))
    index.citescan.scan(conn, lib.paper_dir)
    assert index.citescan.found(conn) == (set(), {(two["gamma"], two["alpha"]): 2})
    with conn:
        conn.execute("DELETE FROM reftext WHERE id = ?", (two["alpha"],))
    assert index.citescan.scan(conn, lib.paper_dir) == 1
    assert index.citescan.found(conn)[1] == {(two["gamma"], two["alpha"]): 2}


def test_an_incremental_scan_equals_a_full_one(lib, two):
    before = index.dump(lib.index_path)
    index.refresh(lib, full=True)
    assert index.dump(lib.index_path) == before and before["reftext"]


def test_the_reader_and_the_agent_edit_one_map(http):
    status, shown = http("GET", "/api/links")
    assert status == 200 and shown == {"links": [], "hidden": [], "clusters": [], "places": {}}
    paper = http("GET", "/api/library")[1]["papers"][0]["id"]
    status, answer = http("POST", "/api/links", {"place": {paper: [3, 4]}})
    assert status == 200 and answer == {"undo": {"place": {paper: None}}}
    assert http("GET", "/api/links")[1]["places"] == {paper: [3.0, 4.0]}
    assert http("POST", "/api/links", {"wrong": 1})[0] >= 400
    assert [work["doi"] for work in http("GET", "/api/links/missing?limit=5")[1]["works"]] == ["10.1234/gamma"]


def test_the_tools_stand_for_the_commands():
    assert mcp.command("links_list", {"id": "ab"}) == ["links", "list", "ab"]
    assert mcp.command("links_missing", {"id": "ab", "limit": 9}) == ["links", "missing", "ab", "--limit", "9"]
    assert mcp.command("links_add", {"from": "a", "to": "b", "label": "why"}) == ["links", "add", "a", "b", "--label", "why"]
    edit = {"cut": [{"from": "a", "to": "b"}]}
    assert mcp.command("links_apply", edit) == ["links", "apply", "-"] and json.loads(mcp.piped("links_apply", edit)) == edit
