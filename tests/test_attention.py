from test_cli import run
from test_notes import filled, http  # noqa: F401  (fixtures)


def test_the_reader_reports_what_it_selects_and_an_agent_reads_it(http):
    code, lib = http("GET", "/api/library")
    paper = lib["papers"][0]["id"]
    code, body = run("viewing")
    assert body["data"]["open"] is False
    chosen = {"page": 2, "quote": "CO2 uptake", "rects": [[0.1, 0.2, 0.4, 0.22]]}
    code, seen = http("POST", "/api/viewing", {"paper": paper, "page": 2, "selection": chosen})
    assert code == 200 and seen["selection"] == chosen
    code, body = run("viewing")
    data = body["data"]
    assert data["open"] and data["paper"]["id"] == paper and data["page"] == 2 and data["selection"]["quote"] == "CO2 uptake"
    assert data["read"].endswith("--pages 2")
    code, refused = http("POST", "/api/viewing", {"paper": paper, "page": 0})
    assert code == 400 and refused["error"]["code"] == "bad_viewing"
    http("POST", "/api/viewing", {"paper": None, "page": None, "selection": None})
    assert run("viewing")[1]["data"]["open"] is False


def test_an_agent_invites_the_reader_and_reads_the_answer(http):
    code, lib = http("GET", "/api/library")
    paper = lib["papers"][0]["id"]
    code, body = run("invite", paper[:8], "co2 uptake in Al(HCOO)3", "--text", "the key number")
    assert code == 0, body
    made = body["data"]
    assert made["page"] == 2 and made["author"] == "Claude" and made["status"] == "pending" and made["rects"]
    for x0, y0, x1, y1 in made["rects"]:
        assert 0 <= x0 < x1 <= 1 and 0 <= y0 < y1 <= 1
    code, shown = http("GET", "/api/invitations?pending=1")
    assert [each["id"] for each in shown["invitations"]] == [made["id"]] and shown["invitations"][0]["source"]["label"]
    code, answered = http("POST", f"/api/invitations/{made['id']}", {"answer": "followed"})
    assert answered["status"] == "followed"
    code, again = http("POST", f"/api/invitations/{made['id']}", {"answer": "declined"})
    assert again["status"] == "followed"
    assert http("GET", "/api/invitations?pending=1")[1]["invitations"] == []
    code, body = run("invite", paper[:8], "--page", "1", "--as", "pi", "--wait", "--timeout", "0.2")
    assert body["data"]["answer"] == "timeout"
    assert run("invitations", "--pending")[1]["data"]["count"] == 1
    assert run("invite", paper[:8])[1]["error"]["code"] == "bad_page"
    assert run("invite", paper[:8], "a sentence this paper never wrote")[1]["error"]["code"] == "sentence_not_found"
    assert run("invite", paper[:8], "--page", "1", "--as", "user")[1]["error"]["code"] == "reader_name"
    assert run("notes", "watch", "--once")[1]["data"]["printed"] == 0
