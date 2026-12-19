"""CSL-JSON to BibTeX, RIS and formatted text."""

from __future__ import annotations

import re
import warnings

from .csl import tidy, year

CSL_NAMESPACE = "http://purl.org/net/xbiblio/csl"
NUMBER_LABEL = re.compile(r"^[\[(]?\d+[\].)]?\s*")

BIBTEX_TYPE = {"article-journal": "article", "journal-article": "article", "proceedings-article": "inproceedings",
               "book-chapter": "incollection", "article": "article", "book": "book", "chapter": "incollection",
               "paper-conference": "inproceedings", "thesis": "phdthesis", "report": "techreport",
               "posted-content": "misc", "dataset": "misc"}
RIS_TYPE = {"article-journal": "JOUR", "journal-article": "JOUR", "proceedings-article": "CONF",
            "book-chapter": "CHAP", "article": "JOUR", "book": "BOOK", "chapter": "CHAP",
            "paper-conference": "CONF", "thesis": "THES", "report": "RPRT", "posted-content": "UNPB",
            "dataset": "DATA"}


def names(item: dict, role: str = "author") -> list[str]:
    out = []
    for person in item.get(role) or []:
        if person.get("family"):
            out.append(f"{person['family']}, {person.get('given', '')}".strip(", "))
        elif person.get("literal") or person.get("name"):
            out.append(person.get("literal") or person.get("name"))
    return out


def braces(text: str) -> str:
    return "{" + text.replace("{", "\\{").replace("}", "\\}") + "}"


def to_bibtex(item: dict) -> str:
    item = tidy(item)
    fields = [
        ("author", " and ".join(names(item))),
        ("title", item.get("title")),
        ("journal", item.get("container-title")),
        ("year", year(item)),
        ("volume", item.get("volume")),
        ("number", item.get("issue")),
        ("pages", (item.get("page") or "").replace("-", "--") or None),
        ("publisher", item.get("publisher")),
        ("edition", item.get("edition")),
        ("version", item.get("version")),
        ("doi", item.get("DOI")),
        ("url", item.get("URL")),
    ]
    body = ",\n".join(f"  {k} = {braces(str(v))}" for k, v in fields if v)
    kind = "manual" if item.get("genre") == "Manual" else BIBTEX_TYPE.get(item.get("type", ""), "misc")
    return f"@{kind}{{{item.get('citation-key', item.get('id', 'unknown'))},\n{body}\n}}\n"


def to_ris(item: dict) -> str:
    item = tidy(item)
    lines = [f"TY  - {RIS_TYPE.get(item.get('type', ''), 'GEN')}"]
    lines += [f"AU  - {name}" for name in names(item)]
    for tag, value in (("TI", item.get("title")), ("T2", item.get("container-title")), ("J2", item.get("container-title-short")),
                       ("PY", year(item)), ("VL", item.get("volume")), ("IS", item.get("issue")),
                       ("DO", item.get("DOI")), ("UR", item.get("URL")), ("PB", item.get("publisher"))):
        if value:
            lines.append(f"{tag}  - {value}")
    page = item.get("page") or ""
    if page:
        start, _, end = page.partition("-")
        lines.append(f"SP  - {start}")
        if end:
            lines.append(f"EP  - {end}")
    lines.append("ER  - ")
    return "\n".join(lines) + "\n"


def to_text(items: list[dict], style: str) -> list[str]:
    """Each item formatted by the CSL style at `style` (a file path, or a style citeproc-py bundles); a numbered style's label ("[1]", "1.") is left off, since a copied reference stands alone."""
    from .refusal import Refusal

    try:
        from citeproc import Citation, CitationItem, CitationStylesBibliography, CitationStylesStyle, formatter
        from citeproc.source.json import CiteProcJSON
    except ImportError:
        raise Refusal("missing_extra", "citeproc-py for formatted citations",
                      "pip install 'paperbank[cite]'") from None
    clean = []
    for n, item in enumerate(items):
        kept = {k: v for k, v in tidy(item).items() if k != "citation-key"}
        kept.setdefault("id", f"item-{n}")
        kept.setdefault("type", "article")
        clean.append(kept)
    with warnings.catch_warnings():
        warnings.filterwarnings("ignore", message="The following arguments for", module="citeproc")
        source = CiteProcJSON(clean)
    try:
        csl_style = CitationStylesStyle(style, validate=False)
    except Exception:
        raise Refusal("unknown_style", f"a CSL style file (got {style!r})",
                      "paperbank cite <id> --as text --style harvard-cite-them-right") from None
    numbered = "numeric" in csl_style.root.xpath("//cs:category/@citation-format", namespaces={"cs": CSL_NAMESPACE})
    bibliography = CitationStylesBibliography(csl_style, source, formatter.plain)
    for item in clean:
        bibliography.register(Citation([CitationItem(item["id"])]))
    entries = []
    for entry in bibliography.bibliography():
        text = str(entry).strip()
        if numbered:
            text = NUMBER_LABEL.sub("", text, count=1)
        entries.append(text)
    return entries
