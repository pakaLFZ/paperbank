from paperbank.analyse.verify import schema_errors, verify
from paperbank.policy import DEFAULT_POLICY

PAGES = ["The CO2 uptake of MOF-1 reaches 3.2 mmol g−1 at 298 K and 1 bar.",
         "However, the model neglects framework flexibility. This extends the earlier work."]


def analysis(**over):
    base = {
        "study_type": "experimental",
        "research_question": {"text": "q", "evidence": [{"page": 1, "quote": "The CO2 uptake of MOF-1 reaches"}]},
        "claims": [{"text": "uptake is high", "kind": "headline", "strength": "strong",
                    "evidence": [{"page": 1, "quote": "CO2 uptake of MOF-1 reaches 3.2 mmol"}]},
                   {"text": "invented", "kind": "supporting", "evidence": [{"page": 1, "quote": "this sentence is not in the paper at all"}]}],
        "methods": [], "materials_systems": [],
        "measurements": [{"quantity": "CO2 uptake", "value": "3.2", "unit": "mmol g-1",
                          "evidence": [{"page": 1, "quote": "reaches 3.2 mmol g−1 at 298 K"}]},
                         {"quantity": "CO2 uptake", "value": "4.5", "unit": "mmol g-1",
                          "evidence": [{"page": 1, "quote": "reaches 3.2 mmol g−1 at 298 K"}]}],
        "limitations": [{"text": "no flexibility", "who": "authors",
                         "evidence": [{"page": 1, "quote": "the model neglects framework flexibility"}]}],
        "relations": [{"type": "extends", "target_doi": "10.1234/REF", "evidence": [{"page": 2, "quote": "This extends the earlier work"}]},
                      {"type": "uses", "target_doi": "10.9999/unknown", "evidence": [{"page": 2, "quote": "This extends the earlier work"}]}],
        "tags": {"controlled": ["MOF", "not-in-vocab"], "proposed_new": ["host dynamics"]},
        "summary_3_sentences": "a. b. c.", "not_found": [],
    }
    base.update(over)
    return base


def test_schema_accepts_valid_and_names_errors():
    assert schema_errors(analysis()) == []
    errors = schema_errors(analysis(study_type="poetry"))
    assert errors and errors[0].startswith("study_type")


def test_verify_keeps_grounded_and_drops_the_rest():
    out, stats = verify(analysis(), PAGES, {"10.1234/ref"}, DEFAULT_POLICY)
    assert [c["text"] for c in out["claims"]] == ["uptake is high"]
    assert out["claims"][0]["evidence"][0]["verified"] is True
    assert [m["value"] for m in out["measurements"]] == ["3.2"]
    assert out["limitations"][0]["evidence"][0]["page"] == 2
    assert "moved-page" in out["limitations"][0]["evidence"][0]["check"]
    assert [r["target_doi"] for r in out["relations"]] == ["10.1234/ref"]
    assert out["tags"] == {"controlled": ["host-dynamics", "mof"], "proposed_new": ["not-in-vocab"]}
    assert stats["dropped"]["claims"] == {"no_located_quote": 1}
    assert stats["dropped"]["measurements"] == {"value_not_in_quote": 1}
    assert stats["dropped"]["relations"] == {"target_not_in_reference_list": 1}


def test_verify_honours_agent_no_answers():
    out, stats = verify(analysis(verification=[{"item": "claims[0]", "answer": "no"}]), PAGES, set(), DEFAULT_POLICY)
    assert out["claims"] == []
    assert stats["dropped"]["claims"]["agent_answered_no"] == 1


def test_verify_offsets_point_at_the_quote():
    out, _ = verify(analysis(), PAGES, set(), DEFAULT_POLICY)
    ev = out["measurements"][0]["evidence"][0]
    assert PAGES[0][ev["start"]:ev["end"]].startswith("reaches 3.2")
