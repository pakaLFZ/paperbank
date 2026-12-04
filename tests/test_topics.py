"""The Topics page: papers grouped by topic and named by their tags, and the reader's pins."""

from paperbank import topics
from test_cli import run
from test_notes import filled, http  # noqa: F401


def library_of(groups):
    docs = []
    for name, tag, words in groups:
        for i in range(8):
            docs.append({
                "id": f"{name}{i:02d}",
                "title": f"{words} study number {i}",
                "text": f"{words} {words} measured under conditions {i}",
                "tags": [tag],
                "year": 2000 + i,
            })
    return docs


GROUPS = [
    ("a", "linker-rotation", "linker rotation barrier dynamics"),
    ("b", "grain-boundary", "grain boundary segregation steel alloy"),
    ("c", "battery-cathode", "lithium battery cathode cycling capacity"),
]


def test_the_same_papers_give_the_same_folders_and_each_paper_one_folder():
    docs = library_of(GROUPS)
    first = topics.folders(docs)
    again = topics.folders(list(reversed(docs)))
    assert first == again
    seen = []
    for folder in first:
        seen.extend(folder["papers"])
        for inner in folder["folders"]:
            seen.extend(inner["papers"])
    assert sorted(seen) == sorted(doc["id"] for doc in docs)


def leaves(folders):
    for folder in folders:
        if folder["folders"]:
            yield from leaves(folder["folders"])
        else:
            yield folder


def test_folders_follow_shared_words_and_are_named_by_their_tags():
    folders = topics.folders(library_of(GROUPS))
    assert len(folders) == len(GROUPS)
    for folder in leaves(folders):
        assert len({paper[0] for paper in folder["papers"]}) == 1, folder
    for folder in folders:
        assert folder["label"] and all(inner["label"].casefold() != folder["label"].casefold() for inner in folder["folders"])
    named = " ".join(folder["label"] for folder in folders).casefold()
    assert sum(tag.replace("-", " ") in named for _, tag, _ in GROUPS) >= 2, named


def test_merged_words_make_one_folder_under_its_name():
    groups = [
        ("a", "pore-size", "pore size distribution adsorbent"),
        ("b", "cavity-detection", "cavity detection algorithm protein"),
        ("c", "battery-cathode", "lithium battery cathode cycling capacity"),
    ]
    apart = topics.folders(library_of(groups))
    assert len(apart) == 3
    joined = topics.folders(library_of(groups), {"Cavity": ["pore", "pocket", "void"]})
    labels = [folder["label"] for folder in joined]
    assert labels.count("Cavity") == 1 and len(joined) == 2, labels
    cavity = next(folder for folder in joined if folder["label"] == "Cavity")
    inside = set(cavity["papers"])
    for inner in cavity["folders"]:
        inside.update(inner["papers"])
    assert {paper[0] for paper in inside} == {"a", "b"}


def test_empty_library_has_no_folders():
    assert topics.folders([]) == []


def test_pins_lead_the_library_and_come_off(http, filled):
    code, lib = http("GET", "/api/library")
    paper = lib["papers"][-1]["id"]
    code, pinned = http("PATCH", f"/api/paper/{paper}", {"pinned": True})
    assert code == 200 and pinned["pinned"] and pinned["title"]
    code, lib = http("GET", "/api/library")
    assert lib["papers"][0]["id"] == paper and lib["papers"][0]["pinned"]
    code, shown = http("GET", "/api/topics")
    assert code == 200 and any(each["id"] == paper and each["pinned"] for each in shown["papers"])
    every = []
    for folder in shown["folders"]:
        every.extend(folder["papers"])
        for inner in folder["folders"]:
            every.extend(inner["papers"])
    assert paper in every
    code, unpinned = http("PATCH", f"/api/paper/{paper}", {"pinned": False})
    assert unpinned["pinned"] is None and unpinned["title"] == pinned["title"]


def test_a_pinned_supplement_still_leads_the_library(http, filled, monkeypatch):
    from paperbank.notes import routes

    code, lib = http("GET", "/api/library")
    paper = lib["papers"][0]["id"]
    real = routes.paper_rows

    def without(conn, where="1", params=()):
        rows = real(conn, where, params)
        return [row for row in rows if row["id"] != paper] if where.startswith("kind") else rows

    monkeypatch.setattr(routes, "paper_rows", without)
    code, lib = http("GET", "/api/library")
    assert paper not in [each["id"] for each in lib["papers"]]
    http("PATCH", f"/api/paper/{paper}", {"pinned": True})
    code, lib = http("GET", "/api/library")
    assert lib["papers"][0]["id"] == paper


def test_agents_pin_and_list_topics(filled):
    code, out = run("pin", filled.library_ids()[0][:8])
    assert code == 0 and out["data"]["pinned"]
    code, out = run("topics")
    assert code == 0 and out["data"]["pinned"][0]["id"] == filled.library_ids()[0]
    code, out = run("pin", filled.library_ids()[0][:8], "--off")
    assert code == 0 and out["data"]["pinned"] is None


def test_agents_merge_topics(filled):
    code, out = run("topics", "--merge", "Cavity", "pore", "free volume")
    assert code == 0 and out["data"]["merged"] == {"Cavity": ["pore", "free volume"]}
    code, out = run("topics", "--unmerge", "Cavity")
    assert code == 0 and out["data"]["merged"] == {}
