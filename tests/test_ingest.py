import shutil

from paperbank import index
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
