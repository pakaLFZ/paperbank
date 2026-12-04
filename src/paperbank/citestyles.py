"""The citation styles paperbank ships: CSL files in `styles/`, taken unchanged from the CSL project's style repository (zotero.org/styles, CC BY-SA 3.0), each one that citeproc-py formats without error. A style is named by its file's stem. `EXAMPLE` is the paper the Settings page shows every style on."""

from __future__ import annotations

from pathlib import Path

from .refusal import Refusal

FOLDER = Path(__file__).resolve().parent / "styles"
DEFAULT = "harvard-cite-them-right"
STYLES = {
    "harvard-cite-them-right": "Harvard (Cite Them Right)",
    "apa": "APA 7th edition",
    "chicago-author-date": "Chicago author-date",
    "chicago-note-bibliography": "Chicago notes and bibliography",
    "modern-language-association": "MLA 9th edition",
    "ieee": "IEEE",
    "vancouver": "Vancouver",
    "american-medical-association": "AMA 11th edition",
    "nature": "Nature",
    "science": "Science",
    "cell": "Cell",
    "american-chemical-society": "ACS",
    "royal-society-of-chemistry": "RSC",
    "angewandte-chemie": "Angewandte Chemie",
    "american-physics-society": "APS (Physical Review)",
    "american-institute-of-physics": "AIP",
    "elsevier-harvard": "Elsevier author-date",
    "elsevier-with-titles": "Elsevier numbered",
    "springer-basic-author-date": "Springer author-date",
}

EXAMPLE = {
    "id": "attention-is-all-you-need",
    "type": "paper-conference",
    "title": "Attention is all you need",
    "author": [
        {"family": "Vaswani", "given": "Ashish"},
        {"family": "Shazeer", "given": "Noam"},
        {"family": "Parmar", "given": "Niki"},
        {"family": "Uszkoreit", "given": "Jakob"},
        {"family": "Jones", "given": "Llion"},
        {"family": "Gomez", "given": "Aidan N."},
        {"family": "Kaiser", "given": "Łukasz"},
        {"family": "Polosukhin", "given": "Illia"},
    ],
    "container-title": "Advances in Neural Information Processing Systems",
    "volume": "30",
    "page": "5998-6008",
    "publisher": "Curran Associates",
    "issued": {"date-parts": [[2017]]},
}


def path(style: str) -> str:
    if style not in STYLES:
        raise Refusal("unknown_style", f"one of the citation styles paperbank ships: {', '.join(STYLES)} (got {style!r})",
                      f"paperbank cite <id> --as text --style {DEFAULT}")
    return str(FOLDER / f"{style}.csl")
