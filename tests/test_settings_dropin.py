"""The Settings page's citation style, the styles paperbank ships, and PDFs dropped on the Library page."""

import json
import time
import urllib.request

from conftest import make_pdf
from paperbank import citeformat, citestyles
from paperbank.notes.dropin import Dropin
from test_cli import ALPHA, run
from test_notes import filled, http  # noqa: F401

ITEM = {
    "id": "x",
    "type": "article-journal",
    "title": "Alpha Framework Breathing Under Pressure",
    "author": [{"family": "Alpha", "given": "A."}],
    "issued": {"date-parts": [[2020]]},
    "container-title": "Journal A",
    "volume": "5",
    "page": "1-9",
}


def test_every_shipped_style_formats_and_numbered_labels_are_dropped():
    for style in citestyles.STYLES:
        text = citeformat.to_text([ITEM], citestyles.path(style))[0]
        assert "Alpha" in text and not text[0].isdigit() and not text.startswith(("[", "(")), (style, text)


def test_the_chosen_style_is_kept_and_used(http):
    code, lib = http("GET", "/api/library")
    paper = lib["papers"][0]["id"]
    code, shown = http("GET", "/api/settings")
    assert shown["cite_style"] == citestyles.DEFAULT and len(shown["cite_styles"]) == len(citestyles.STYLES)
    assert all(style["example"] for style in shown["cite_styles"])
    code, saved = http("PATCH", "/api/settings", {"cite_style": "apa"})
    assert saved["cite_style"] == "apa"
    code, cited = http("GET", f"/api/cite/{paper}")
    assert cited["style"] == "apa" and cited["text"].startswith("Alpha, A. (2020)")
    code, refused = http("PATCH", "/api/settings", {"cite_style": "harvard1"})
    assert code == 400 and refused["error"]["code"] == "unknown_style"


def post_pdf(base, name, data):
    request = urllib.request.Request(base + "/api/inbox", data, {"X-Filename": name}, method="POST")
    with urllib.request.urlopen(request, timeout=10) as answer:
        return json.load(answer)


def test_dropped_pdfs_are_filed_and_one_without_a_doi_keeps_none(http, filled, tmp_path, monkeypatch):
    analysed = []
    monkeypatch.setattr(Dropin, "ingest", lambda self, batch: run("ingest")[1]["data"]["results"])
    monkeypatch.setattr(Dropin, "analyse", lambda self, papers: analysed.extend(papers))
    make_pdf(tmp_path / "a.pdf", [ALPHA.replace("alpha", "gamma").replace("Alpha Framework Breathing Under Pressure", "Gamma Linker Rotation Barriers")])
    make_pdf(tmp_path / "b.pdf", ["A lecture handout with no identifier at all"])
    first = post_pdf(http.base, "Gamma%20paper.pdf", (tmp_path / "a.pdf").read_bytes())
    second = post_pdf(http.base, "my%20handout.pdf", (tmp_path / "b.pdf").read_bytes())
    assert first["name"] == "Gamma paper.pdf" and first["status"] in ("waiting", "filing", "added")
    deadline = time.monotonic() + 30
    while True:
        code, state = http("GET", "/api/inbox")
        if not state["running"] or time.monotonic() > deadline:
            break
        time.sleep(0.2)
    statuses = {}
    for entry in state["files"]:
        statuses[entry["name"]] = entry["status"]
    assert statuses == {"Gamma paper.pdf": "added", "my handout.pdf": "added"}, state
    record = json.loads((filled.paper_dir(second["id"]) / "record.json").read_text())
    assert record["csl"]["title"] == "my handout" and not record["csl"].get("DOI")
    assert sorted(analysed) == sorted([first["id"], second["id"]])
    request = urllib.request.Request(http.base + "/api/inbox", b"not a pdf", {"X-Filename": "x.pdf"}, method="POST")
    try:
        urllib.request.urlopen(request, timeout=10)
        assert False
    except urllib.error.HTTPError as error:
        assert json.load(error)["error"]["code"] == "not_a_pdf"
