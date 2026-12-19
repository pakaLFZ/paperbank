"""What a citation points to: the core on values, and the two reader routes on a small library."""

import json
import threading
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer

import pytest

from paperbank import cited, policy, schemas, serve
from paperbank.store import read_json, write_json
from test_cli import ALPHA, run

REFERENCES = [
    {"key": "r1", "author": "C Gamma", "year": "2019", "article-title": "Gamma linker rotation barriers", "DOI": "10.1234/GAMMA"},
    {"key": "r2", "unstructured": "Delta, D. & Eps, E. Breathing of soft porous crystals under pressure. J. Porous Mater. 12, 34 (2018)."},
    {"key": "r3", "DOI": "10.1234/only-a-doi"},
]


def test_entry_takes_the_label_off_and_joins_breaks():
    assert cited.entry("[12] A. Smith. Deep learn-\ning of things. J. X, 2020.") == ("12", "A. Smith. Deep learning of things. J. X, 2020.")
    assert cited.entry("3. Jones, B. Title\nwrapped. Nature 1, 2 (2001).") == ("3", "Jones, B. Title wrapped. Nature 1, 2 (2001).")
    assert cited.entry("[VSP+17] Vaswani et al. Attention, 2017.")[0] == "VSP+17"
    assert cited.entry("Smith, A. (2020). A paper. J. X, 1.")[0] is None
    assert cited.number("12") == 12 and cited.number("VSP+17") is None


def test_printed_doi_reads_broken_dois_and_arxiv_numbers():
    assert cited.printed_doi("Nature 596, 583 (2021). https://doi.org/10.1038/s41586-\n021-03819-2") == "10.1038/s41586-021-03819-2"
    assert cited.printed_doi("Cell 1 (2020). doi:10.1016/j.\ncell.2020.01.001.") == "10.1016/j.cell.2020.01.001"
    assert cited.printed_doi("CoRR, abs/1409.0473, 2014.") == "10.48550/arxiv.1409.0473"
    assert cited.printed_doi("arXiv preprint arXiv:1607.06450, 2016.") == "10.48550/arxiv.1607.06450"
    assert cited.printed_doi("Smith, A. A paper. J. X 1, 2 (2020).") is None


def test_registry_text_puts_the_fields_together():
    assert cited.registry_text(REFERENCES[0]) == "C Gamma. Gamma linker rotation barriers (2019)."
    assert cited.registry_text(REFERENCES[1]).startswith("Delta, D. & Eps, E.")
    assert cited.registry_text({"author": "KA Dill", "article-title": "When will it be solved?", "journal-title": "Curr. Opin.", "volume": "17", "first-page": "342", "year": "2007"}) == \
        "KA Dill. When will it be solved? Curr. Opin. 17, 342 (2007)."
    assert cited.registry_text({}) == ""


def test_registry_reference_by_number_when_it_agrees_else_by_words():
    printed = "C. Gamma, Gamma linker rotation barriers, J. Chem. 2019, 4, 5."
    assert cited.registry_reference(printed, 1, REFERENCES, 5, 4) is REFERENCES[0]
    breathing = "D. Delta and E. Eps, Breathing of soft porous crystals under pressure, J. Porous Mater., 2018, 12, 34."
    assert cited.registry_reference(breathing, 1, REFERENCES, 5, 4) is REFERENCES[1]
    assert cited.registry_reference("Q. Other, Unrelated words here, 1999.", 3, REFERENCES, 5, 4) is None


def test_titled_needs_the_whole_title_and_the_year():
    papers = [{"id": "a", "title": "Attention Is All You Need", "year": 2017}, {"id": "b", "title": "Deep Learning", "year": 2015}]
    assert cited.titled("Vaswani, A. et al. Attention is all you need. NeurIPS (2017).", "", papers, 4)["id"] == "a"
    assert cited.titled("Vaswani, A. et al. Attention is all you need. NeurIPS (2018).", "", papers, 4) is None
    assert cited.titled("Vaswani, A. et al. Attention is what you need. NeurIPS (2017).", "", papers, 4) is None
    assert cited.titled("LeCun, Y. Deep learning. Nature (2015).", "", papers, 4) is None
    assert cited.titled("4. Vaswani 2017", "Attention is all you need", papers, 4)["id"] == "a"


def test_is_reference_rejects_figures_and_sections():
    assert cited.is_reference("Smith, A., Jones, B. A paper. J. X 1, 2 (2020).", False, 2026)
    assert not cited.is_reference("Figure 1: The model, its parts. 2020.", True, 2026)
    assert not cited.is_reference("6.1 Machine Translation On the WMT 2014 task, the model, as shown.", False, 2026)
    assert not cited.is_reference("Methodology: Claudio Mirabello.", False, 2026)
    assert not cited.is_reference("Smith, A., Jones, B. A paper. J. X 1, 2 (2031).", False, 2026)
    assert cited.is_reference("A short entry", True, 2026)


def test_policy_fields_added_later_leave_an_older_policy_file_as_it_was(lib):
    older = dict(policy.DEFAULT_POLICY)
    for key in policy.LATER:
        older.pop(key)
    write_json(lib.policy_path, older)
    assert lib.policy() == older
    assert policy.digest(lib.policy()) == policy.digest(older)
    assert policy.setting(lib.policy(), "cited_title_words_min") == 4
    assert set(policy.LATER).isdisjoint(schemas.POLICY["required"])
    with pytest.raises(Exception):
        policy.check({key: value for key, value in older.items() if key != "title_match_min"})


@pytest.fixture
def http(lib, drop):
    drop("alpha", [ALPHA, "The uptake is large [1]."])
    drop("gamma", ["Gamma Linker Rotation Barriers\ndoi: 10.1234/gamma"])
    code, body = run("ingest")
    assert body["data"]["counts"] == {"added": 2}
    ids = {}
    for result in body["data"]["results"]:
        ids[result["doi"]] = result["id"]
    folder = lib.paper_dir(ids["10.1234/alpha"])
    record = read_json(folder / "crossref.json")
    record["reference"] = REFERENCES
    write_json(folder / "crossref.json", record)
    server = ThreadingHTTPServer(("127.0.0.1", 0), serve.make_handler(lib))
    server.daemon_threads = True
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_address[1]}"

    def get(path):
        try:
            with urllib.request.urlopen(base + path, timeout=10) as answer:
                return answer.status, json.load(answer)
        except urllib.error.HTTPError as error:
            return error.code, json.load(error)

    get.ids = ids
    yield get
    server.shutdown()


def test_cited_route_finds_the_library_paper_by_doi_and_by_title(http):
    alpha, gamma = http.ids["10.1234/alpha"], http.ids["10.1234/gamma"]
    code, body = http(f"/api/cited/{alpha[:12]}?n=1")
    found = body["reference"]
    assert code == 200 and found["source"] == "registry" and found["doi"] == "10.1234/gamma" and found["by"] == "doi"
    assert found["paper"]["id"] == gamma and found["paper"]["title"] == "Gamma Linker Rotation Barriers"
    assert found["citation"]["style"] and found["text"] == "C Gamma. Gamma linker rotation barriers (2019)."
    printed = "[7] C. Gamma, Gamma Linker Rotation\nBarriers, J. Chem., 2019, 4, 5."
    code, body = http(f"/api/cited/{alpha[:12]}?text={urllib.request.quote(printed)}")
    found = body["reference"]
    assert found["n"] == 7 and found["label"] == "7" and found["by"] == "doi" and found["paper"]["id"] == gamma
    assert found["text"] == "C. Gamma, Gamma Linker Rotation Barriers, J. Chem., 2019, 4, 5."


def test_cited_route_for_a_paper_elsewhere_and_for_what_is_not_a_reference(http):
    alpha = http.ids["10.1234/alpha"]
    printed = "[2] Z. Zeta, Other work, J. Y, 2015, 1, 2. doi:10.5555/zeta.1"
    code, body = http(f"/api/cited/{alpha[:12]}?text={urllib.request.quote(printed)}")
    assert body["reference"]["doi"] == "10.5555/zeta.1" and body["reference"]["paper"] is None and body["reference"]["citation"] is None
    code, body = http(f"/api/cited/{alpha[:12]}?text={urllib.request.quote('Figure 2: The cell, its pores. 2020.')}")
    assert code == 200 and body == {"reference": None}
    code, body = http(f"/api/cited/{alpha[:12]}?n=9")
    assert body == {"reference": None}
    code, body = http(f"/api/cited/{alpha[:12]}")
    assert code == 400 and body["error"]["code"] == "missing_args" and body["error"]["fix"]


def test_cited_work_formats_the_registry_record_and_refuses_by_name(http):
    code, body = http("/api/cited-work?doi=10.1234/gamma&style=apa")
    assert code == 200 and body["doi"] == "10.1234/gamma" and "Gamma" in body["citation"]["text"] and body["citation"]["style"] == "apa"
    code, body = http("/api/cited-work?doi=10.1234/nothing")
    assert code == 400 and body["error"]["code"] == "unknown_doi" and "doi.org" in body["error"]["fix"]
    code, body = http("/api/cited-work")
    assert code == 400 and body["error"]["code"] == "missing_args"
