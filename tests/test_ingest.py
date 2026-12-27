import shutil

import pytest

from paperbank import index, resolver
from paperbank.cli.library import open_store
from paperbank.ingest import Ingest
from paperbank.store import read_json

ALPHA = "Alpha Framework Breathing Under Pressure\nA. Alpha\ndoi: 10.1234/alpha"


def ingest():
    cfg, store = open_store()
    with store.lock():
        return Ingest(store, cfg).run()


def test_add_then_sha_duplicate_deleted(lib, drop):
    drop("one", [ALPHA, "page two"])
    [first] = ingest()
    assert first["action"] == "added" and first["doi"] == "10.1234/alpha"
    record = read_json(lib.paper_dir(first["id"]) / "record.json")
    assert record["csl"]["type"] == "article-journal" and record["file"]["pages"] == 2
    copy = lib.paper_dir(first["id"]) / "paper.pdf"
    shutil.copy(copy, lib.inbox / "again.pdf")
    [second] = ingest()
    assert second["action"] == "duplicate-deleted" and second["by"] == "sha256"
    assert not list(lib.inbox.iterdir())


def test_confirmed_doi_duplicate_deleted_and_unconfirmed_reviewed(lib, drop):
    drop("one", [ALPHA])
    drop("two", [ALPHA, "different bytes"])
    drop("wrong", ["Something Else Entirely\ndoi: 10.1234/alpha"])
    results = {r["source"]: r for r in ingest()}
    assert results["one.pdf"]["action"] == "added"
    assert results["two.pdf"]["action"] == "duplicate-deleted" and results["two.pdf"]["by"] == "doi"
    assert results["wrong.pdf"]["action"] == "review"
    assert results["wrong.pdf"]["reason"] == "doi_not_confirmed_by_title"
    assert (lib.review_dir(results["wrong.pdf"]["id"]) / "paper.pdf").is_file()


def test_supporting_information_linked_not_deleted(lib, drop):
    drop("a-si", ["Supporting Information\nAlpha Framework Breathing Under Pressure\ndoi: 10.1234/alpha"])
    drop("b-paper", [ALPHA])
    results = {r["source"]: r for r in ingest()}
    si = results["a-si.pdf"]
    assert si["kind"] == "supporting-information" and si["parent"] is None
    assert results["b-paper.pdf"]["linked_si"] == [si["id"]]
    assert read_json(lib.paper_dir(si["id"]) / "record.json")["parent"] == results["b-paper.pdf"]["id"]


def test_publisher_replaces_manuscript(lib, drop):
    drop("ms", ["Accepted Manuscript\nAlpha Framework Breathing Under Pressure\ndoi: 10.1234/alpha"])
    [ms] = ingest()
    drop("pub", [ALPHA])
    [pub] = ingest()
    assert pub["action"] == "added" and pub["replaced"] == ms["id"]
    assert not lib.paper_dir(ms["id"]).exists()
    drop("ms2", ["Accepted Manuscript\nAlpha Framework Breathing Under Pressure\ndoi: 10.1234/alpha", "x"])
    [again] = ingest()
    assert again["action"] == "duplicate-deleted"


def test_part_files_and_dotfiles_ignored(lib, drop):
    drop("one", [ALPHA])
    (lib.inbox / "one.pdf").rename(lib.inbox / ".one.pdf.part")
    assert ingest() == []
    assert (lib.inbox / ".one.pdf.part").exists()


def test_no_doi_goes_to_review(lib, drop):
    drop("anon", ["A paper with no identifier at all"])
    [r] = ingest()
    assert r["action"] == "review" and r["reason"] == "no_doi_found"


def searched(monkeypatch, doi, title):
    from conftest import REGISTRY
    item = {"DOI": doi, "title": title, "type": "journal-article", "source": "Crossref"}
    monkeypatch.setitem(REGISTRY, doi, item)
    monkeypatch.setattr(resolver, "crossref_title_query", lambda text, mailto, rows=5: [{**item, "title": [title]}])


@pytest.mark.parametrize("title, page", [
    ("document reader", "Rehearsal Paper on Test Windows\nThis document was made to try the reader."),
    ("Knowledge-Based Interface Design", "Principles of Mixed Initiative\nThe design of an interface agent. A method based on knowledge of the user."),
    ("Staggered Grids", "Staggered Grids\nA page that carries a title too short to tell it from others."),
])
def test_a_searched_title_whose_words_only_happen_to_be_there_goes_to_review(lib, drop, monkeypatch, title, page):
    searched(monkeypatch, "10.1234/other", title)
    drop("one", [page])
    [r] = ingest()
    assert r["action"] == "review" and r["reason"] == "no_doi_found"


@pytest.mark.parametrize("title, page", [
    ("Efficient cluster expansion for predicting formation energies in substitutional systems", "Efficie cluster expansion for predicting formation energies in substitutional systems\nD. Author"),
    ("Aluminum formate, Al(HCOO) <sub>3</sub> : An earth-abundant material for CO <sub>2</sub> capture", "MATERIALS\nAluminum formate, Al(HCOO)3: An earth-abundant material for CO2 capture"),
])
def test_a_searched_title_that_stands_on_the_page_files_the_paper(lib, drop, monkeypatch, title, page):
    searched(monkeypatch, "10.1234/right", title)
    drop("one", [page])
    [r] = ingest()
    assert r["action"] == "added" and r["doi"] == "10.1234/right"


def test_incremental_index_equals_full(lib, drop, tmp_path):
    drop("one", [ALPHA])
    drop("two", ["Gamma Linker Rotation Barriers\ndoi: 10.1234/gamma"])
    ingest()
    incremental = index.dump(lib.index_path)
    index.refresh(lib, full=True)
    assert index.dump(lib.index_path) == incremental


def test_reindex_keeps_ids_when_policy_changes(lib, drop):
    drop("one", [ALPHA])
    [r] = ingest()
    policy = lib.policy()
    policy["title_match_min"] = 0.5
    from paperbank.store import write_json
    write_json(lib.policy_path, policy)
    index.refresh(lib, full=True)
    assert lib.library_ids() == [r["id"]]


def test_parallel_preparation_files_in_inbox_order(lib, drop, monkeypatch):
    cfg, store = open_store()
    for n in range(6):
        drop(f"p{n}", [ALPHA if n % 2 == 0 else "Gamma Linker Rotation Barriers\ndoi: 10.1234/gamma", str(n)])
    with store.lock():
        results = Ingest(store, {**cfg, "ingest_jobs": 3}).run()
    assert [r["source"] for r in results] == [f"p{n}.pdf" for n in range(6)]
    assert [r["action"] for r in results] == ["added", "added"] + ["duplicate-deleted"] * 4
    assert not list(lib.inbox.iterdir())


IOP_COVER = ("PAPER OPEN ACCESS\nAlpha Framework Breathing Under Pressure\n"
             "To cite this article: A Alpha et al 2020 J. A 1 100\nView the article online for updates and enhancements.\n"
             "You may also like\nGamma Linker Rotation Barriers\nC Gamma et al.\n- doi: 10.1234/gamma\n"
             "This content was downloaded from IP address 10.0.0.1 on 04/11/2026 at 07:39")


def test_cover_page_related_articles_neither_resolve_nor_confirm(lib, drop):
    drop("iop", [IOP_COVER, ALPHA])
    [r] = ingest()
    assert r["action"] == "added" and r["doi"] == "10.1234/alpha"
    drop("iop-only-related", [IOP_COVER.replace("Alpha Framework Breathing Under Pressure", "Delta Paper"), "body"])
    [only] = ingest()
    assert only["action"] == "review" and only["reason"] == "no_doi_found"


def test_reopen_then_resolve_refiles_under_the_same_id(lib, drop):
    from paperbank.cli import curate
    from types import SimpleNamespace as Args
    drop("one", [ALPHA, "Gamma Linker Rotation Barriers"])
    [r] = ingest()
    reopened = curate.cmd_review(Args(action="reopen", id=r["id"][:10], doi=None, confirm=False, no_doi=False))
    assert reopened["previous_doi"] == "10.1234/alpha" and not lib.paper_dir(r["id"]).exists()
    assert read_json(lib.review_dir(r["id"]) / "reason.json")["reason"] == "reopened"
    assert not list((lib.root / "by-name").iterdir())
    assert index.connect(lib.index_path).execute("SELECT count(*) FROM papers").fetchone()[0] == 0
    curate.cmd_review(Args(action="resolve", id=r["id"][:10], doi="10.1234/gamma", confirm=False, no_doi=False))
    [again] = ingest()
    assert again["id"] == r["id"] and again["doi"] == "10.1234/gamma"
    assert read_json(lib.paper_dir(r["id"]) / "record.json")["csl"]["title"] == "Gamma Linker Rotation Barriers"
    assert [p.name.split("_")[0] for p in (lib.root / "by-name").iterdir()] == ["Gamma"]


def long_documents_from(lib, pages_min):
    from paperbank.store import write_json
    policy = lib.policy()
    policy["long_document_pages"] = pages_min
    write_json(lib.policy_path, policy)


def test_long_document_under_a_short_registry_record_goes_to_review(lib, drop, monkeypatch):
    from conftest import REGISTRY
    monkeypatch.setitem(REGISTRY, "10.1234/alpha", {**REGISTRY["10.1234/alpha"], "page": "100-101"})
    long_documents_from(lib, 4)
    drop("manual", [ALPHA, "chapter 1", "chapter 2", "chapter 3", "chapter 4", "chapter 5", "chapter 6"])
    [r] = ingest()
    assert r["action"] == "review" and r["reason"] == "page_count_mismatch"
    reason = read_json(lib.review_dir(r["id"]) / "reason.json")
    assert reason["pdf_pages"] == 7 and reason["registry_pages"] == 2 and reason["doi"] == "10.1234/alpha"
    drop("paper", [ALPHA, "results", "methods", "references"])
    [short] = ingest()
    assert short["action"] == "added"


def test_long_document_citing_a_paper_goes_to_review_and_nothing_is_deleted(lib, drop):
    long_documents_from(lib, 4)
    drop("paper", [ALPHA, "results"])
    [paper] = ingest()
    cover = "Alpha Framework Breathing Under Pressure\nSoftware Manual, version 3"
    drop("manual", [cover, "How to cite: A. Alpha, J. A (2020), doi: 10.1234/alpha", "chapter 1", "chapter 2"])
    [r] = ingest()
    assert r["action"] == "review" and r["reason"] == "doi_only_on_citation_page"
    assert read_json(lib.review_dir(r["id"]) / "reason.json")["doi_pages"] == [2]
    assert lib.library_ids() == [paper["id"]]
    drop("book", [cover + "\ndoi: 10.1234/alpha", "How to cite: doi: 10.1234/alpha", "chapter 1", "chapter 2"])
    [book] = ingest()
    assert book["action"] == "duplicate-deleted"


def test_supplement_title_below_a_contents_box_files_under_its_article(lib, drop):
    drop("paper", [ALPHA])
    [paper] = ingest()
    drop("supplement", ["This file contains:\nFigs. S1 to S3\nSupplementary Materials for\n"
                        "Alpha Framework Breathing Under Pressure\ndoi: 10.1234/alpha", "Fig. S1", "Fig. S2", "Fig. S3"])
    [si] = ingest()
    assert si["action"] == "added" and si["kind"] == "supporting-information" and si["parent"] == paper["id"]


def test_supplement_named_by_file_when_its_doi_is_filed(lib, drop):
    drop("alpha", [ALPHA])
    [paper] = ingest()
    drop("alpha_si_001", [ALPHA, "Table S1"])
    [si] = ingest()
    assert si["kind"] == "supporting-information" and si["parent"] == paper["id"]


def test_doi_duplicate_of_other_length_is_reviewed_and_deleted_one_is_recorded(lib, drop):
    drop("one", [ALPHA])
    [first] = ingest()
    drop("long", [ALPHA, "a", "b", "c", "d"])
    drop("near", [ALPHA, "cover"])
    results = {r["source"]: r for r in ingest()}
    assert results["long.pdf"]["action"] == "review"
    assert results["long.pdf"]["reason"] == "doi_duplicate_different_length"
    assert results["near.pdf"]["action"] == "duplicate-deleted"
    events = (lib.paper_dir(first["id"]) / "events.jsonl").read_text()
    assert results["near.pdf"]["id"] in events and "duplicate-deleted" in events


def test_review_resolve_supplement_of_files_the_supplement(lib, drop):
    from test_cli import run

    drop("one", [ALPHA])
    [paper] = ingest()
    drop("long", [ALPHA, "a", "b", "c", "d"])
    [held] = ingest()
    code, body = run("review", "resolve", held["id"][:12], "--supplement-of", paper["id"][:12])
    assert code == 0 and body["data"]["supplement_of"] == paper["id"]
    [si] = ingest()
    assert si["kind"] == "supporting-information" and si["parent"] == paper["id"]
    code, body = run("show", paper["id"][:12])
    assert [s["id"] for s in body["data"]["supplements"]] == [si["id"]]


ROTORS_TITLE = "Designing Geared Molecular Rotors in Flexible Metal-Organic Frameworks"
ROTORS = {"title": ROTORS_TITLE, "type": "article", "DOI": "10.48550/arXiv.2610.36647",
          "author": [{"family": "Stracke", "given": "Konstantin"}], "issued": {"date-parts": [[2026]]},
          "publisher": "arXiv", "source": "DataCite"}


def arxiv_registry(monkeypatch):
    from conftest import REGISTRY
    from paperbank import resolver
    monkeypatch.setitem(REGISTRY, "10.48550/arxiv.2610.36647", ROTORS)
    monkeypatch.setattr(resolver, "csl_for_arxiv", lambda arxiv_id: None)


def test_arxiv_preprint_filed_by_its_datacite_doi_from_the_stamp(lib, drop, monkeypatch):
    arxiv_registry(monkeypatch)
    drop("preprint", [f"{ROTORS_TITLE}\nK. Stracke\narXiv:2610.36647v1 [cond-mat.mtrl-sci] 3 Oct 2026"])
    [r] = ingest()
    assert r["action"] == "added" and r["doi"] == "10.48550/arxiv.2610.36647"


def test_arxiv_preprint_filed_by_its_file_name_without_a_stamp(lib, drop, monkeypatch):
    arxiv_registry(monkeypatch)
    drop("2610.36647v1", [f"{ROTORS_TITLE}\nK. Stracke"])
    [r] = ingest()
    assert r["action"] == "added" and r["doi"] == "10.48550/arxiv.2610.36647"


def test_arxiv_file_name_whose_record_title_differs_goes_to_review(lib, drop, monkeypatch):
    arxiv_registry(monkeypatch)
    drop("2610.36647v1", ["Some other paper about grain boundaries in copper"])
    [r] = ingest()
    assert r["action"] == "review"
