"""Zotero, both ways (spec/app/zotero.md): a Zotero data directory built with Zotero's own tables, imported with its marks and notes (twice, adding nothing the second time), and the library exported as a zip Zotero imports."""

import json
import sqlite3
import zipfile

import pymupdf
import pytest

from conftest import make_pdf
from paperbank import index as index_mod
from paperbank.notes import routes
from paperbank.notes.dropin import DROPINS, Dropin
from paperbank.zotero import library, marks
from paperbank.zotero.export import ZoteroExport
from paperbank.zotero.importer import ZoteroImport, stated_record
from test_cli import ALPHA, run

TABLES = """
CREATE TABLE items (itemID INTEGER PRIMARY KEY, itemTypeID INT NOT NULL, dateAdded TIMESTAMP DEFAULT CURRENT_TIMESTAMP, libraryID INT NOT NULL, key TEXT NOT NULL);
CREATE TABLE itemTypesCombined (itemTypeID INT NOT NULL PRIMARY KEY, typeName TEXT NOT NULL, display INT DEFAULT 1 NOT NULL, custom INT NOT NULL);
CREATE TABLE fieldsCombined (fieldID INT NOT NULL PRIMARY KEY, fieldName TEXT NOT NULL, label TEXT, fieldFormatID INT, custom INT NOT NULL);
CREATE TABLE itemDataValues (valueID INTEGER PRIMARY KEY, value UNIQUE);
CREATE TABLE itemData (itemID INT, fieldID INT, valueID, PRIMARY KEY (itemID, fieldID));
CREATE TABLE creators (creatorID INTEGER PRIMARY KEY, firstName TEXT, lastName TEXT, fieldMode INT);
CREATE TABLE creatorTypes (creatorTypeID INTEGER PRIMARY KEY, creatorType TEXT);
CREATE TABLE itemCreators (itemID INT NOT NULL, creatorID INT NOT NULL, creatorTypeID INT NOT NULL DEFAULT 1, orderIndex INT NOT NULL DEFAULT 0);
CREATE TABLE itemAttachments (itemID INTEGER PRIMARY KEY, parentItemID INT, linkMode INT, contentType TEXT, path TEXT);
CREATE TABLE itemAnnotations (itemID INTEGER PRIMARY KEY, parentItemID INT NOT NULL, type INTEGER NOT NULL, authorName TEXT, text TEXT, comment TEXT, color TEXT, pageLabel TEXT, sortIndex TEXT NOT NULL, position TEXT NOT NULL, isExternal INT NOT NULL);
CREATE TABLE itemNotes (itemID INTEGER PRIMARY KEY, parentItemID INT, note TEXT, title TEXT);
CREATE TABLE tags (tagID INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE);
CREATE TABLE itemTags (itemID INT NOT NULL, tagID INT NOT NULL, type INT NOT NULL);
CREATE TABLE deletedItems (itemID INTEGER PRIMARY KEY);
INSERT INTO itemTypesCombined VALUES (1, 'journalArticle', 1, 0), (2, 'attachment', 1, 0), (3, 'annotation', 1, 0), (4, 'note', 1, 0), (5, 'report', 1, 0);
INSERT INTO fieldsCombined VALUES (1, 'title', NULL, NULL, 0), (2, 'date', NULL, NULL, 0), (3, 'DOI', NULL, NULL, 0), (4, 'institution', NULL, NULL, 0);
INSERT INTO creatorTypes VALUES (1, 'author'), (2, 'editor');
"""


def in_pdf_space(page, rect):
    inverse = ~page.transformation_matrix
    a = pymupdf.Point(rect.x0, rect.y0) * inverse
    b = pymupdf.Point(rect.x1, rect.y1) * inverse
    return [min(a.x, b.x), min(a.y, b.y), max(a.x, b.x), max(a.y, b.y)]


@pytest.fixture
def zotero(tmp_path):
    folder = tmp_path / "Zotero"
    (folder / "storage" / "AAAA1111").mkdir(parents=True)
    (folder / "storage" / "BBBB2222").mkdir(parents=True)
    alpha = folder / "storage" / "AAAA1111" / "Alpha - 2020.pdf"
    make_pdf(alpha, [ALPHA, "page two of alpha"])
    make_pdf(folder / "storage" / "BBBB2222" / "handout.pdf", ["A lecture handout with no identifier at all"])
    with pymupdf.open(alpha) as document:
        page = document[0]
        words = in_pdf_space(page, page.search_for("Breathing Under")[0])
    db = sqlite3.connect(folder / "zotero.sqlite")
    db.executescript(TABLES)
    rows = [
        (1, 1, "ITEMALPH"), (2, 2, "AAAA1111"), (3, 5, "ITEMHAND"), (4, 2, "BBBB2222"), (5, 2, "CCCC3333"),
        (10, 3, "ANNHIGH1"), (11, 3, "ANNNOTE1"), (12, 3, "ANNINK01"), (13, 3, "ANNEXT01"), (14, 3, "ANNGONE1"), (20, 4, "NOTEITEM"),
    ]
    for item_id, type_id, key in rows:
        db.execute("INSERT INTO items(itemID, itemTypeID, libraryID, key) VALUES (?, ?, 1, ?)", (item_id, type_id, key))
    for value_id, (item_id, field_id, value) in enumerate([(1, 1, "Alpha Framework Breathing Under Pressure"), (1, 2, "2020-00-00 2020"), (1, 3, "10.1234/alpha"),
                                                           (3, 1, "Handout on Gates"), (3, 2, "2019-03-01 March 2019"), (3, 3, "10.1234/gamma"), (3, 4, "Gate University")], start=1):
        db.execute("INSERT INTO itemDataValues VALUES (?, ?)", (value_id, value))
        db.execute("INSERT INTO itemData VALUES (?, ?, ?)", (item_id, field_id, value_id))
    db.execute("INSERT INTO creators VALUES (1, 'Cora', 'Gate', 0), (2, 'Gate Lab', 'Gate Lab', 1)")
    db.execute("INSERT INTO itemCreators VALUES (3, 1, 1, 0), (3, 2, 2, 1)")
    db.execute("INSERT INTO itemAttachments VALUES (2, 1, 1, 'application/pdf', 'storage:Alpha - 2020.pdf'), (4, 3, 0, 'application/pdf', 'storage:handout.pdf'),"
               " (5, 3, 2, 'application/pdf', '/nowhere/gone.pdf')")
    annotations = [
        (10, 1, "Breathing Under", "<p>the <b>key</b> words</p>", "#2ea8e5", {"pageIndex": 0, "rects": [words]}, 0),
        (11, 2, "", "check this", "#ffd400", {"pageIndex": 1, "rects": [[100, 700, 122, 722]]}, 0),
        (12, 4, "", "", "#5fb236", {"pageIndex": 0, "width": 2, "paths": [[100, 100, 150, 120]]}, 0),
        (13, 1, "already drawn in the file", "", "#ffd400", {"pageIndex": 0, "rects": [[10, 10, 20, 20]]}, 1),
        (14, 1, "deleted in Zotero", "", "#ffd400", {"pageIndex": 0, "rects": [[10, 10, 20, 20]]}, 0),
    ]
    for item_id, kind, text, comment, color, position, external in annotations:
        db.execute("INSERT INTO itemAnnotations VALUES (?, 2, ?, NULL, ?, ?, ?, '1', '0', ?, ?)",
                   (item_id, kind, text, comment, color, json.dumps(position), external))
    db.execute("INSERT INTO deletedItems VALUES (14)")
    db.execute("INSERT INTO tags VALUES (1, 'MOF gates')")
    db.execute("INSERT INTO itemTags VALUES (10, 1, 0)")
    db.execute("INSERT INTO itemNotes VALUES (20, 1, '<p>Read for the <i>MOF</i> project.</p><ul><li>gates</li></ul>', 'Read')")
    db.commit()
    db.close()
    return folder, words


def test_a_zotero_folder_is_read_as_values(zotero):
    folder, _ = zotero
    found = library.read(folder)
    names = sorted(each["name"] for each in found["attachments"])
    assert names == ["Alpha - 2020.pdf", "handout.pdf"]
    assert found["skipped"] == [{"key": "CCCC3333", "name": "gone.pdf", "why": "file not found"}]
    alpha = next(each for each in found["attachments"] if each["name"] == "Alpha - 2020.pdf")
    assert [a["key"] for a in alpha["annotations"]] == ["ANNHIGH1", "ANNNOTE1", "ANNINK01", "ANNEXT01"]
    assert alpha["annotations"][0]["tags"] == ["MOF gates"] and alpha["notes"][0]["key"] == "NOTEITEM"
    hand = next(each for each in found["attachments"] if each["name"] == "handout.pdf")
    record = stated_record(hand["item"], hand["name"])
    assert record["type"] == "report" and record["title"] == "Handout on Gates" and record["issued"] == {"date-parts": [[2019]]}
    assert record["author"] == [{"family": "Gate", "given": "Cora"}] and record["editor"] == [{"literal": "Gate Lab"}]
    assert record["publisher"] == "Gate University" and "DOI" not in record
    with pytest.raises(Exception) as refused:
        library.read(folder.parent / "nowhere")
    assert refused.value.code == "no_zotero"


def test_import_files_papers_with_their_marks_once(lib, zotero, monkeypatch):
    folder, words = zotero
    DROPINS.clear()
    monkeypatch.setattr(Dropin, "ingest", lambda self, batch: run("ingest")[1]["data"]["results"])

    def reference_for(paper):
        conn = index_mod.connect(lib.index_path, readonly=True)
        try:
            return routes.reference_text(conn, paper)
        finally:
            conn.close()

    importer = ZoteroImport(lib)
    summary = importer.run(folder, lambda: routes.notes_for(lib), reference_for)
    assert summary["added"] == 2 and summary["marks"] == 4 and summary["skipped"] == {"file not found": 1}, summary
    assert summary["left_out"] == {"already in the PDF itself": 1}
    papers = {}
    for paper in lib.library_ids():
        papers[json.loads((lib.paper_dir(paper) / "record.json").read_text())["csl"]["title"]] = paper
    hand = json.loads((lib.paper_dir(papers["Handout on Gates"]) / "record.json").read_text())
    assert hand["resolution"]["method"] == "stated-no-doi" and not hand["csl"].get("DOI")
    alpha = json.loads((lib.paper_dir(papers["Alpha Framework Breathing Under Pressure"]) / "record.json").read_text())
    assert alpha["csl"]["DOI"] == "10.1234/alpha"
    notes = routes.notes_for(lib)
    try:
        found = notes.search(paper=papers["Alpha Framework Breathing Under Pressure"])
        kinds = sorted(note["kind"] for note in found)
        assert kinds == ["highlight", "ink", "note", "note"]
        highlight = next(note for note in found if note["kind"] == "highlight")
        with pymupdf.open(lib.paper_dir(papers["Alpha Framework Breathing Under Pressure"]) / "paper.pdf") as document:
            page = document[0]
            box = page.search_for("Breathing Under")[0]
            expected = [box.x0 / page.rect.width, box.y0 / page.rect.height, box.x1 / page.rect.width, box.y1 / page.rect.height]
        assert highlight["anchor"]["rects"][0] == pytest.approx(expected, abs=1e-4)
        assert highlight["body"] == "the **key** words" and highlight["tags"] == ["mof-gates"] and highlight["color"] == "#2ea8e5"
        pinned = [note["body"] for note in found if note["kind"] == "note"]
        assert "Read for the *MOF* project.\n\n- gates" in pinned and "check this" in pinned
        before = len(notes.search(limit=1000))
    finally:
        notes.close()
    again = importer.run(folder, lambda: routes.notes_for(lib), reference_for)
    assert again["already_here"] == 2 and again["added"] == 0
    notes = routes.notes_for(lib)
    try:
        assert len(notes.search(limit=1000)) == before
    finally:
        notes.close()


def test_export_writes_ris_and_pdfs_with_marks(lib, zotero, monkeypatch, tmp_path):
    folder, _ = zotero
    DROPINS.clear()
    monkeypatch.setattr(Dropin, "ingest", lambda self, batch: run("ingest")[1]["data"]["results"])
    ZoteroImport(lib).run(folder, lambda: routes.notes_for(lib), lambda paper: "")
    out = tmp_path / "out.zip"
    summary = ZoteroExport(lib).write(lib.library_ids(), lambda p: json.loads((lib.paper_dir(p) / "record.json").read_text()),
                                      lambda: routes.notes_for(lib), out)
    assert summary["papers"] == 2 and summary["marks"] == 4 and summary["notes"] == 3, summary
    with zipfile.ZipFile(out) as bundle:
        ris = bundle.read("paperbank-for-zotero/paperbank.ris").decode()
        pdfs = [name for name in bundle.namelist() if name.endswith(".pdf")]
        assert len(pdfs) == 2
        for name in pdfs:
            assert f"L1  - {name.removeprefix('paperbank-for-zotero/')}" in ris
        alpha = next(name for name in pdfs if "Alpha" in name)
        with pymupdf.open(stream=bundle.read(alpha)) as document:
            kinds = sorted(annot.type[1] for page in document for annot in page.annots())
    assert kinds == ["Highlight", "Ink", "Text", "Text"]
    assert "T2  - Journal A" in ris and "N1  - <p><b>p. 1</b> · highlight</p><blockquote><p>Breathing Under</p></blockquote><p>the **key** words</p>" in ris


def test_marks_round_trip_through_the_page_matrices():
    document = pymupdf.open()
    page = document.new_page(width=612, height=792)
    page.set_cropbox(pymupdf.Rect(50, 50, 562, 742))
    shown = marks.shown_box(page, [50, 642, 306, 742])
    assert shown == pytest.approx([0, 0, 0.5, 100 / 692], abs=1e-4)
    point = marks.shown_to_pdf(page, 0.5, 0.5)
    assert (point.x, point.y) == pytest.approx((256, 346))
    assert marks.text_of("<p>a &amp; b<br/>c</p><p><strong>d</strong></p>") == "a & b\nc\n\n**d**"
    assert marks.note_id(1, "ANNHIGH1") == marks.note_id(1, "ANNHIGH1") != marks.note_id(2, "ANNHIGH1")
