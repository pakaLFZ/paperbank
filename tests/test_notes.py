"""The reader's notes: the store, its HTTP routes in serve, and the agent's CLI verbs."""

import json
import threading
import time
import urllib.request
from http.server import ThreadingHTTPServer

import pytest

from paperbank import index, serve
from paperbank.notes import links, sentence, shape
from paperbank.notes.db import Notes
from test_cli import ALPHA, run

HIGHLIGHT = {"page": 2, "kind": "highlight", "anchor": {"rects": [[0.1, 0.2, 0.5, 0.22]]}, "quote": "CO2 uptake is large"}


@pytest.fixture
def filled(lib, drop):
    drop("one", [ALPHA, "The CO2 uptake in Al(HCOO)3 is large."])
    run("ingest")
    return lib


@pytest.fixture
def http(filled):
    server = ThreadingHTTPServer(("127.0.0.1", 0), serve.make_handler(filled))
    server.daemon_threads = True
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_address[1]}"

    def call(method, path, body=None):
        data = json.dumps(body).encode() if body is not None else None
        request = urllib.request.Request(base + path, data, {"Content-Type": "application/json"}, method=method)
        try:
            with urllib.request.urlopen(request, timeout=10) as answer:
                return answer.status, json.load(answer)
        except urllib.error.HTTPError as error:
            return error.code, json.load(error)

    call.base = base
    yield call
    server.shutdown()


def test_attached_files_and_pdf_ranges(http, filled):
    base = http.base
    body = b"\x89PNG fake image bytes"
    request = urllib.request.Request(base + "/api/files", body, {"X-Filename": "plot%20one.png"}, method="POST")
    with urllib.request.urlopen(request, timeout=10) as answer:
        saved = json.load(answer)
    assert saved["name"] == "plot one.png" and saved["type"] == "image/png" and saved["size"] == len(body)
    with urllib.request.urlopen(base + saved["url"], timeout=10) as answer:
        assert answer.read() == body and answer.headers["Content-Type"] == "image/png"
    code, refused = http("GET", "/files/" + "0" * 64 + "/missing.png")
    assert code == 400 and refused["error"]["code"] == "no_file"
    code, lib = http("GET", "/api/library")
    pdf = f"{base}/pdf/{lib['papers'][0]['id']}"
    with urllib.request.urlopen(pdf, timeout=10) as answer:
        whole = answer.read()
        assert answer.headers["Accept-Ranges"] == "bytes" and "immutable" in answer.headers["Cache-Control"]
    with urllib.request.urlopen(urllib.request.Request(pdf, headers={"Range": "bytes=0-9"}), timeout=10) as answer:
        assert answer.status == 206 and answer.read() == whole[:10]
        assert answer.headers["Content-Range"] == f"bytes 0-9/{len(whole)}"


def test_page_pictures_are_drawn_once_and_kept(http, filled):
    pytest.importorskip("pymupdf")
    code, lib = http("GET", "/api/library")
    paper = lib["papers"][0]["id"]
    with urllib.request.urlopen(f"{http.base}/pages/{paper}/1.jpg", timeout=40) as answer:
        first = answer.read()
        assert answer.headers["Content-Type"] == "image/jpeg" and "immutable" in answer.headers["Cache-Control"]
    assert first[:2] == b"\xff\xd8"
    kept = filled.root / "cache" / "pages" / paper[:2] / paper
    for _ in range(200):
        if (kept / "2.jpg").is_file():
            break
        time.sleep(0.1)
    assert (kept / "1.jpg").read_bytes() == first and (kept / "2.jpg").is_file()
    code, refused = http("GET", f"/pages/{paper}/9.jpg")
    assert code == 400 and refused["error"]["code"] == "no_picture"


def test_desktop_origin_may_read(http):
    request = urllib.request.Request(http.base + "/api/library", headers={"Origin": "tauri://localhost"})
    with urllib.request.urlopen(request, timeout=10) as answer:
        assert answer.headers["Access-Control-Allow-Origin"] == "tauri://localhost"
    request = urllib.request.Request(http.base + "/api/library", headers={"Origin": "https://example.org"})
    with urllib.request.urlopen(request, timeout=10) as answer:
        assert answer.headers["Access-Control-Allow-Origin"] is None
    request = urllib.request.Request(http.base + "/api/notes", method="OPTIONS", headers={"Origin": "http://tauri.localhost"})
    with urllib.request.urlopen(request, timeout=10) as answer:
        assert answer.status == 204 and "PATCH" in answer.headers["Access-Control-Allow-Methods"]


def test_shape_checks_and_labels():
    assert shape.cite_label("Kai Peksa; B. Lang", 2015) == "Peksa & Lang 2015"
    assert shape.cite_label("Kai Peksa; B. Lang; C. Wu", 2015) == "Peksa et al. 2015"
    assert shape.cite_label("Doe, Jane", None) == "Doe"
    assert shape.search_terms("co2 upt") == '"co2" "upt"*'
    assert shape.check_new({**HIGHLIGHT, "paper": "abc"})["color"] == "#f5d90a"
    for bad in ({"kind": "scribble"}, {"page": 0}, {"anchor": {"box": [0, 0, 1, 1]}}, {"color": "yellow"}):
        with pytest.raises(Exception) as caught:
            shape.check_new({**HIGHLIGHT, "paper": "abc", **bad})
        assert caught.value.code == "bad_note"


def test_a_reader_made_id_is_kept_and_a_repeat_changes_nothing(tmp_path):
    notes = Notes(tmp_path / "notes")
    made = notes.create({**HIGHLIGHT, "paper": "p1", "id": "0123456789ab"}, "user", "")
    again = notes.create({**HIGHLIGHT, "paper": "p1", "id": "0123456789ab", "body": "sent twice"}, "user", "")
    assert made["id"] == again["id"] == "0123456789ab" and again["body"] == "" and len(notes.search()) == 1
    with pytest.raises(Exception) as caught:
        notes.create({**HIGHLIGHT, "paper": "p1", "id": "../escape"}, "user", "")
    assert caught.value.code == "bad_note"
    assert notes.set_shot("0123456789ab", b"\x89PNG")["shot"] and notes.shot_path("0123456789ab").is_file()


def test_store_threads_search_and_delete(tmp_path):
    notes = Notes(tmp_path / "notes")
    first = notes.create({**HIGHLIGHT, "paper": "p1", "body": "Compare with **ZIF-8**", "tags": ["Uptake", "co2"]},
                         "user", "Alpha 2020 Alpha Framework")
    notes.create({"paper": "p1", "page": 1, "kind": "region", "anchor": {"box": [0, 0, 0.5, 0.5]}}, "user", "",
                 shot=b"\x89PNG")
    assert first["tags"] == ["uptake", "co2"] and notes.shot_path(notes.search(kind="region")[0]["id"]).is_file()
    assert [n["id"] for n in notes.search("zif")] == [first["id"]]
    assert [n["id"] for n in notes.search("alpha framework")] == [first["id"]]
    notes.reply(first["id"], "Agreed, see Table 2", "agent")
    assert notes.search("table")[0]["replies"] == 1
    assert [n["id"] for n in notes.search(commented=True)] == [first["id"]]
    notes.update(first["id"][:6], {"body": "Edited", "color": "#3366FF"}, "user")
    assert notes.get(first["id"])["color"] == "#3366ff" and not notes.search("zif")
    notes.delete(first["id"], "user")
    assert first["id"] not in [n["id"] for n in notes.search()] and notes.search(deleted=True)
    notes.delete(first["id"], "user", restore=True)
    kinds = [e["kind"] for e in notes.events() if e["kind"] != "library"]
    assert kinds == ["note", "note", "message", "edit", "delete", "restore"]
    assert notes.tags() == ["co2", "uptake"]


def test_http_routes(http):
    code, lib = http("GET", "/api/library")
    paper = lib["papers"][0]["id"]
    assert code == 200 and lib["papers"][0]["label"] == "Alpha 2020"
    code, found = http("GET", "/api/library?q=uptake")
    assert found["pages"][0]["page"] == 2
    code, note = http("POST", "/api/notes", {**HIGHLIGHT, "paper": paper[:8], "body": "first"})
    assert code == 200 and note["source"]["label"] == "Alpha 2020" and note["paper"] == paper
    code, refused = http("POST", "/api/notes", {**HIGHLIGHT, "paper": paper, "kind": "nope"})
    assert code == 400 and refused["error"]["code"] == "bad_note" and refused["error"]["fix"]
    code, note = http("POST", f"/api/notes/{note['id']}/messages", {"body": "a reply"})
    assert note["messages"][0]["author"] == "user"
    code, note = http("PATCH", f"/api/notes/{note['id']}", {"tags": ["x"]})
    assert note["tags"] == ["x"]
    code, listed = http("GET", f"/api/notes?paper={paper}")
    assert [n["id"] for n in listed["notes"]] == [note["id"]]
    code, _ = http("DELETE", f"/api/notes/{note['id']}")
    code, listed = http("GET", "/api/notes")
    assert listed["notes"] == []
    http("POST", "/api/reading", {"paper": paper, "page": 2})
    code, summary = http("GET", f"/api/paper/{paper[:8]}")
    assert summary["read"]["page"] == 2 and summary["record"]["csl"]["title"]


def test_cite_rename_and_remove_a_paper(http, filled):
    code, lib = http("GET", "/api/library")
    paper = lib["papers"][0]["id"]
    code, cited = http("GET", f"/api/cite/{paper[:8]}")
    assert code == 200 and cited["bibtex"].startswith("@") and cited["ris"].startswith("TY  -")
    code, renamed = http("PATCH", f"/api/paper/{paper}", {"title": "My own name"})
    assert renamed["title"] == "My own name"
    code, found = http("GET", "/api/library?q=own%20name")
    assert found["papers"][0]["title"] == "My own name"
    record = json.loads((filled.paper_dir(paper) / "record.json").read_text())
    assert record["csl"]["title"] != "My own name"
    code, note = http("POST", "/api/notes", {**HIGHLIGHT, "paper": paper})
    assert note["source"]["title"] == "My own name"
    code, removed = http("DELETE", f"/api/paper/{paper}?notes=1")
    assert code == 200 and removed["notes_deleted"] == 1
    assert (filled.root / "trash" / paper / "paper.pdf").is_file() and not filled.paper_dir(paper).exists()
    code, lib = http("GET", "/api/library")
    assert lib["papers"] == []
    code, listed = http("GET", "/api/notes")
    assert listed["notes"] == []


def test_agent_verbs(http, capsys):
    code, lib = http("GET", "/api/library")
    paper = lib["papers"][0]["id"]
    code, note = http("POST", "/api/notes", {**HIGHLIGHT, "paper": paper, "body": "why so large?"})
    code, body = run("notes", "search", "large")
    assert body["data"]["notes"][0]["id"] == note["id"] and body["data"]["notes"][0]["read"]
    code, body = run("notes", "reply", note["id"], "Because of the formate pockets")
    assert body["data"]["messages"][0]["author"] == "agent"
    code, body = run("notes", "reply", note["id"], "x", "--as", "user")
    assert code == 2 and body["error"]["code"] == "reader_name"
    code, body = run("notes", "export", paper[:8])
    assert "> CO2 uptake is large" in body["data"]["markdown"] and "**agent:**" in body["data"]["markdown"]


def test_watch_prints_only_the_reader(filled, capsys):
    notes = Notes(filled.root / "notes")
    paper = json.loads(json.dumps(run("filter", "--query", "{}")[1]))["data"]["papers"][0]["id"]
    mine = notes.create({**HIGHLIGHT, "paper": paper, "body": "look here"}, "user", "")
    notes.reply(mine["id"], "seen", "agent")
    notes.reply(mine["id"], "thanks", "user")
    from paperbank.cli import notes as notes_cli
    capsys.readouterr()
    notes_cli.watch(notes, 0, once=True)
    lines = [json.loads(line) for line in capsys.readouterr().out.splitlines()]
    assert [(line["kind"], line["text"]) for line in lines] == [("note", "look here"), ("message", "thanks")]
    assert lines[0]["read"] == f"paperbank notes show {mine['id']}"


def test_watch_goes_on_past_an_edit_of_the_links_map(filled, drop, capsys):
    drop("two", ["Gamma Linker Rotation Barriers\ndoi:10.1234/gamma"])
    run("ingest")
    first, second = [paper["id"] for paper in run("filter", "--query", "{}")[1]["data"]["papers"]]
    notes = Notes(filled.root / "notes")
    seq = notes.last_seq()
    notes.create({**HIGHLIGHT, "paper": first, "body": "before"}, "user", "")
    links.edit(index.connect(filled.index_path, readonly=True), notes, {"link": [{"from": first, "to": second}]}, "user")
    notes.create({**HIGHLIGHT, "paper": second, "body": "after"}, "user", "")
    from paperbank.cli import notes as notes_cli
    capsys.readouterr()
    assert notes_cli.watch(notes, seq, once=True) == {"after": seq + 3, "printed": 2}
    lines = [json.loads(line) for line in capsys.readouterr().out.splitlines()]
    assert [(line["kind"], line["text"]) for line in lines] == [("note", "before"), ("note", "after")]


def test_open_pages_hear_when_the_librarys_papers_change(http, filled, drop):
    stream = urllib.request.urlopen(http.base + "/api/events", timeout=10)

    def heard():
        for line in stream:
            if line.startswith(b"data: "):
                return json.loads(line[6:])

    drop("two", ["Gamma Linker Rotation Barriers\ndoi:10.1234/gamma"])
    run("ingest")
    assert (heard()["kind"], len(http("GET", "/api/library")[1]["papers"])) == ("library", 2)
    paper = http("GET", "/api/library")[1]["papers"][0]["id"]
    http("PATCH", f"/api/paper/{paper}", {"title": "Renamed"})
    assert heard()["kind"] == "library"
    http("DELETE", f"/api/paper/{paper}")
    assert (heard()["kind"], len(http("GET", "/api/library")[1]["papers"])) == ("library", 1)
    notes = Notes(filled.root / "notes")
    seq = notes.last_seq()
    run("reindex")
    assert notes.events(seq) == []


def test_backup_keeps_notes(filled, tmp_path):
    notes = Notes(filled.root / "notes")
    paper = run("filter", "--query", "{}")[1]["data"]["papers"][0]["id"]
    notes.create({"paper": paper, "page": 1, "kind": "region", "anchor": {"box": [0, 0, 0.5, 0.5]}, "body": "kept"},
                 "user", "", shot=b"\x89PNG")
    code, body = run("backup", "--to", str(tmp_path / "bk"))
    assert code == 0
    copy = Notes(tmp_path / "bk" / "notes")
    assert copy.search("kept")[0]["body"] == "kept" and list((tmp_path / "bk" / "notes" / "shots").glob("*.png"))


def test_sentence_found_across_hyphen_break_and_split_subscript():
    words = [
        (10, 10, 60, 20, "Strong", 0, 0),
        (62, 10, 100, 20, "adsorp-", 0, 0),
        (10, 30, 30, 40, "tion", 0, 1),
        (32, 30, 40, 40, "of", 0, 1),
        (42, 30, 52, 40, "CO", 0, 1),
        (52, 34, 56, 42, "2", 0, 1),
        (58, 30, 70, 40, "here.", 0, 1),
    ]
    hits = sentence.occurrences("adsorption of CO₂", words)
    assert hits == [[1, 2, 3, 4, 5]]
    rects = sentence.line_rects(words, hits[0], 200, 100)
    assert rects == [[0.31, 0.1, 0.5, 0.2], [0.05, 0.3, 0.28, 0.42]]
    assert sentence.occurrences("of", words + [(80, 30, 90, 40, "of", 0, 1)]) == [[3], [7]]
    assert sentence.occurrences("...", words) == []
    assert sentence.matched_text(words, hits[0]) == "adsorption of CO2"
    assert sentence.matched_text([(0, 0, 30, 10, "Al-", 0, 0), (0, 12, 20, 22, "Cu", 0, 1), (24, 12, 40, 22, "alloys", 0, 1)], [0, 1, 2]) == "Al-Cu alloys"


def test_agent_highlights_a_sentence(http):
    code, lib = http("GET", "/api/library")
    paper = lib["papers"][0]["id"]
    code, body = run("notes", "highlight", paper[:8], "co2 uptake in Al(HCOO)3", "--comment", "the key number", "--as", "pi")
    assert code == 0, body
    made = body["data"]["highlights"][0]
    assert made["page"] == 2 and "uptake" in made["quote"]
    code, body = run("notes", "show", made["id"])
    note = body["data"]
    assert note["kind"] == "highlight" and note["author"] == "pi" and note["body"] == "the key number"
    for x0, y0, x1, y1 in note["anchor"]["rects"]:
        assert 0 <= x0 < x1 <= 1 and 0 <= y0 < y1 <= 1
    code, body = run("notes", "highlight", paper[:8], "a sentence this paper never wrote")
    assert code != 0 and body["error"]["code"] == "sentence_not_found"
    code, body = run("notes", "highlight", paper[:8], "CO2 uptake", "missing words", "--page", "2")
    assert body["error"]["code"] == "sentence_not_found"
    code, body = run("notes", "search", "--paper", paper[:8], "--kind", "highlight")
    assert body["data"]["count"] == 1
    code, body = run("notes", "highlight", paper[:8], "x", "--as", "user")
    assert body["error"]["code"] == "reader_name"


def test_library_search_matches_the_word_being_typed(http):
    code, lib = http("GET", "/api/library?q=Breat")
    assert code == 200 and [p["title"] for p in lib["papers"]] == ["Alpha Framework Breathing Under Pressure"]
    code, lib = http("GET", "/api/library?q=CO2%20upt")
    assert [hit["page"] for hit in lib["pages"]] == [2]
