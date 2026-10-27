import json

import pytest

from paperbank import resolver
from paperbank.store import Store

REGISTRY = {
    "10.1234/alpha": {"title": "Alpha Framework Breathing Under Pressure", "type": "journal-article", "DOI": "10.1234/ALPHA",
               "author": [{"family": "Alpha", "given": "A."}], "issued": {"date-parts": [[2020]]},
               "container-title": "Journal A", "source": "Crossref", "reference": [{"DOI": "10.1234/gamma"}]},
    "10.1234/gamma": {"title": "Gamma Linker Rotation Barriers", "type": "journal-article", "DOI": "10.1234/gamma",
               "author": [{"family": "Gamma", "given": "C."}], "issued": {"date-parts": [[2019]]},
               "source": "Crossref"},
}


def make_pdf(path, texts):
    import pymupdf

    doc = pymupdf.open()
    for text in texts:
        page = doc.new_page()
        page.insert_text((50, 72), text, fontsize=10)
    doc.save(str(path))


@pytest.fixture
def lib(tmp_path, monkeypatch):
    cfg = tmp_path / "config.json"
    root = tmp_path / "data"
    cfg.write_text(json.dumps({"root": str(root), "engine": "pymupdf", "fallback_engine": None, "mailto": None}))
    monkeypatch.setenv("PAPERBANK_CONFIG", str(cfg))
    monkeypatch.setattr(resolver, "csl_for_doi",
                        lambda doi, mailto: (json.dumps(REGISTRY[doi]).encode(), dict(REGISTRY[doi]))
                        if doi in REGISTRY else None)
    monkeypatch.setattr(resolver, "crossref_title_query", lambda text, mailto, rows=5: [])
    store = Store(root)
    store.init()
    return store


@pytest.fixture
def drop(lib):
    def put(name, texts):
        make_pdf(lib.inbox / f"{name}.pdf", texts)
        (lib.inbox / f"{name}.json").write_text(json.dumps({"source_name": f"{name}.pdf"}))
    return put
