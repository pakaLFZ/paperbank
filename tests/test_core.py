import pytest

from paperbank import citeformat, csl, doi, identity, pages, policy, query, tags
from paperbank.locate import locate
from paperbank.match import duplicate_action, has_marker, title_match, without_related_blocks
from paperbank.refusal import Refusal
from paperbank.textnorm import normalise_with_map


def test_doi_candidates_strip_punctuation_and_url_forms():
    text = "See https://doi.org/10.1021/ACS.Inorgchem.8b01408. and doi:10.1039/d0mh01710h), also (10.1002/anie.2022(01)7)"
    assert doi.candidates(text) == ["10.1021/acs.inorgchem.8b01408", "10.1039/d0mh01710h", "10.1002/anie.2022(01)7"]


def test_doi_joined_across_hyphenated_line_break():
    assert doi.candidates("DOI: 10.1021/jacs.3c-\n12217 next") == ["10.1021/jacs.3c12217"]


def test_arxiv_id_from_file_name_and_its_doi():
    assert doi.arxiv_from_filename("2610.36647v1.pdf") == "2610.36647"
    assert doi.arxiv_from_filename("2611.32739v1 (1).pdf") == "2611.32739"
    assert doi.arxiv_from_filename("arXiv_1703.06114.PDF") == "1703.06114"
    assert doi.arxiv_from_filename("8041_1_online.pdf") is None
    assert doi.arxiv_from_filename("PhysRev.36.430.pdf") is None
    assert doi.arxiv_doi("2610.36647") == "10.48550/arxiv.2610.36647"
    assert doi.arxiv_candidates("arXiv:2611.32739v2 [cond-mat]", "2610.36647v1.pdf") == ["2611.32739", "2610.36647"]


def test_si_suffix_maps_to_article():
    found = doi.without_si_suffix(["10.1021/acs.inorgchem.8b01408.s001", "10.1021/acs.inorgchem.8b01408"],
                                  policy.DEFAULT_POLICY["si_doi_suffixes"])
    assert found == ["10.1021/acs.inorgchem.8b01408"]


def test_doi_from_filename():
    assert doi.from_filename("10.1002_anie.202201725.pdf") == "10.1002/anie.202201725"
    assert doi.from_filename("ja3c12217.pdf") is None


def test_prefix_resolution_refuses_by_name():
    ids = ["ab" * 32, "ac" * 32]
    assert identity.resolve_prefix("abab", ids) == ids[0]
    with pytest.raises(Refusal) as err:
        identity.resolve_prefix("a", ids)
    assert err.value.code == "bad_id"
    with pytest.raises(Refusal) as err:
        identity.resolve_prefix("ffff", ids)
    assert err.value.code == "unknown_id" and err.value.fix


def test_normalise_map_points_back_to_source():
    text = "The ﬁrst  value is− 3.5 kJ"
    norm, origin = normalise_with_map(text)
    assert norm == "the first value is- 3.5 kj"
    assert text[origin[norm.index("3.5")]] == "3"


def test_locate_exact_ligature_and_hyphenation():
    page = "Intro.\nThe adsorp-\ntion enthalpy of CO2 is −35.2 kJ mol−1 at 298 K in the ﬂexible phase."
    hit = locate("adsorption enthalpy of CO2 is -35.2 kJ mol-1", page, 0.9)
    assert hit["check"] == "exact"
    assert page[hit["start"]:hit["end"]].startswith("adsorp")


def test_locate_fuzzy_and_absent():
    page = "We observed that the framework breathes strongly upon CO2 loading at low temperature."
    assert locate("the framework breathes strongly upon CO2 loadings at low temperature", page, 0.9)["check"].startswith("fuzzy")
    assert locate("the linker does not rotate in any of the simulations we ran", page, 0.9) is None


def test_title_match_and_markers():
    assert title_match("Guest-Induced <i>Switchable</i> Breathing", "## Guest-Induced Switchable Breathing Behavior") == 1.0
    assert title_match("Entirely Different Words Here", "guest induced breathing") == 0.0
    assert has_marker("Supporting Information\nfor the paper", policy.DEFAULT_POLICY["si_patterns"])
    assert not has_marker("Abstract. Supporting Information is available.", policy.DEFAULT_POLICY["si_patterns"])
    assert has_marker("This is the Accepted Manuscript version", policy.DEFAULT_POLICY["manuscript_patterns"])


def test_duplicate_action_prefers_publisher():
    dedupe = policy.DEFAULT_POLICY["dedupe"]
    assert duplicate_action(incoming_manuscript=True, existing_manuscript=False, policy_dedupe=dedupe)["action"] == "delete-incoming"
    assert duplicate_action(incoming_manuscript=False, existing_manuscript=True, policy_dedupe=dedupe)["action"] == "replace-existing"
    assert duplicate_action(incoming_manuscript=False, existing_manuscript=False, policy_dedupe=dedupe)["action"] == "delete-incoming"
    assert duplicate_action(incoming_manuscript=False, existing_manuscript=False,
                            policy_dedupe={"confirmed_doi": "review"})["action"] == "review"


def test_read_covers_every_page_within_budget():
    texts = [f"page {n} " + "x" * (3000 * n) for n in range(1, 9)]
    budget = 10000
    seen, spec, chunks = [], "1-8", []
    while spec:
        out = pages.read(texts, spec, budget)
        assert sum(len(p["text"].encode()) for p in out["pages"]) <= budget
        chunks += out["pages"]
        spec = out["next"]
    rebuilt = {}
    for p in chunks:
        rebuilt.setdefault(p["page"], "")
        rebuilt[p["page"]] += p["text"]
    assert [rebuilt[n] for n in range(1, 9)] == texts


def test_tag_untag_roundtrip():
    texts = ["first page\nline", "", "third"]
    assert pages.untag(pages.tag(texts)) == texts


def test_read_refuses_out_of_range():
    with pytest.raises(Refusal):
        pages.read(["a"], "2-3", 100)


def test_query_compiles_and_refuses_unknown_keys():
    where, params = query.compile_filter({"author": "Kitagawa", "year": {"gte": 2015}, "doi": None,
                                          "tags": {"all": ["mof"]}})
    assert "p.year >= ?" in where and "p.doi IS NULL" in where and params == ["%Kitagawa%", 2015, "mof"]
    with pytest.raises(Refusal) as err:
        query.compile_filter({"journal": "JACS"})
    assert err.value.code == "bad_query"


def test_fts_terms_quote_every_word():
    assert query.fts_terms('linker "rotation" OR') == '"linker" """rotation""" "OR"'
    assert query.fts_terms("linker rot", typing=True) == '"linker" "rot"*'


def test_rrf_orders_by_fused_rank():
    assert [k for k, _ in query.rrf([["a", "b"], ["b", "c"]])][0] == "b"


def test_csl_stored_strips_volatile_and_types():
    raw = {"title": ["A <i>Flexible</i> MOF"], "type": "journal-article", "DOI": "10.1/ABC", "indexed": {}, "score": 1,
           "author": [{"family": "Müller", "given": "J."}], "issued": {"date-parts": [[2021, 3]]},
           "container-title-short": "J. Am. Chem. Soc."}
    item = csl.stored(raw, "f" * 64)
    assert item["title"] == "A Flexible MOF" and item["type"] == "article-journal" and item["DOI"] == "10.1/abc"
    assert "indexed" not in item and item["citation-key"] == "Muller2021Flexible"
    assert csl.by_name(item, "f" * 64) == "Muller_2021_JAmChemSoc_A-Flexible-MOF_ffffffff.pdf"


def test_bibtex_and_ris():
    item = {"id": "x", "citation-key": "K2020A", "type": "article-journal", "title": "T", "container-title": "J",
            "author": [{"family": "K", "given": "A"}], "issued": {"date-parts": [[2020]]}, "page": "1-5", "DOI": "10.1/x"}
    bib = citeformat.to_bibtex(item)
    assert bib.startswith("@article{K2020A,") and "pages = {1--5}" in bib
    ris = citeformat.to_ris(item)
    assert "TY  - JOUR" in ris and "SP  - 1" in ris and "EP  - 5" in ris


def test_tags_normalise_and_promote():
    assert tags.normalise(" Host Dynamics! ") == "host-dynamics"
    assert tags.split_controlled(["MOF", "new thing"], ["mof"]) == (["mof"], ["new-thing"])
    assert tags.promotable({"a": 3, "b": 2, "mof": 9}, ["mof"], 3) == ["a"]


def test_policy_digest_ignores_key_order():
    a = dict(policy.DEFAULT_POLICY)
    b = dict(reversed(list(a.items())))
    assert policy.digest(a) == policy.digest(b)
    with pytest.raises(Refusal):
        policy.check({"version": 1})


def test_related_articles_box_cut_and_cite_line_dois_first():
    page = ("Own Title\nTo cite this article: A Author 2014 New J. Phys. 16 123016\n\n## You may also like\n\n"
            "- [Other Title -](/article/10.1088/1742-6596/1247/1/012008)\nThis content was downloaded")
    patterns = policy.DEFAULT_POLICY["related_block_patterns"]
    assert without_related_blocks(page, patterns) == "Own Title\nTo cite this article: A Author 2014 New J. Phys. 16 123016\n"
    assert without_related_blocks("Related content in the abstract\nmore", patterns).endswith("more")
    tf = "To cite this article: B Writer (2019) A title, J. X, 12:3, DOI: 10.1080/1234.2019.1 more 10.1/zzz"
    assert doi.cited(tf, policy.DEFAULT_POLICY["cite_line_patterns"], reach=60) == ["10.1080/1234.2019.1"]
    assert doi.candidates("[doi:10.1088/1367-2630/16/12/123016](http://dx.doi.org/10.1088/x)")[0] == "10.1088/1367-2630/16/12/123016"


def test_tidy_makes_a_registry_record_plain_and_is_idempotent():
    raw = {"type": "journal-article", "title": ["Energy &amp; Force\n  <sub>2</sub> regression"], "editor": [{}],
           "author": [{"family": "Miret", "given": "S.", "sequence": "first"}, {"name": "The Consortium"}, {"affiliation": []}],
           "original-title": [], "page": "", "article-number": "154104", "volume": "5"}
    item = csl.tidy(raw)
    assert item == {"type": "article-journal", "title": "Energy & Force 2 regression", "volume": "5", "page": "154104",
                    "author": [{"family": "Miret", "given": "S."}, {"literal": "The Consortium"}], "article-number": "154104"}
    assert csl.tidy(item) == item
    assert csl.stored(raw, "ab" * 32)["title"] == "Energy & Force 2 regression"
