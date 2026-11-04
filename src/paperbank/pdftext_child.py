"""Child process for pdftext: `python -m paperbank.pdftext_child <engine> <pdf> <threads>`.

Prints {"pages": [...], "head_raw": "..."} as the last stdout line.
"""

from __future__ import annotations

import json
import sys


def pymupdf_pages(path: str) -> list[str]:
    import pymupdf

    with pymupdf.open(path) as doc:
        return [page.get_text("text") for page in doc]


def docling_pages(path: str, threads: int) -> list[str]:
    from docling.datamodel.accelerator_options import AcceleratorDevice, AcceleratorOptions
    from docling.datamodel.base_models import InputFormat
    from docling.datamodel.pipeline_options import PdfPipelineOptions
    from docling.document_converter import DocumentConverter, PdfFormatOption

    options = PdfPipelineOptions()
    options.do_ocr = False
    options.do_table_structure = True
    options.accelerator_options = AcceleratorOptions(num_threads=threads, device=AcceleratorDevice.CPU)
    converter = DocumentConverter(format_options={InputFormat.PDF: PdfFormatOption(pipeline_options=options)})
    doc = converter.convert(path).document
    count = max(doc.pages) if doc.pages else 0
    return [doc.export_to_markdown(page_no=n, escape_underscores=False) for n in range(1, count + 1)]


def raw_head(path: str, count: int = 2) -> str:
    """Plain text of the first pages including running headers and footers, where DOIs usually sit; pages are separated by a form feed."""
    try:
        import pymupdf

        with pymupdf.open(path) as doc:
            return "\f".join(doc[i].get_text("text") for i in range(min(count, len(doc))))
    except ImportError:
        import pypdfium2

        doc = pypdfium2.PdfDocument(path)
        return "\f".join(doc[i].get_textpage().get_text_range() for i in range(min(count, len(doc))))


def main() -> None:
    engine, path, threads = sys.argv[1], sys.argv[2], int(sys.argv[3])
    pages = docling_pages(path, threads) if engine == "docling" else pymupdf_pages(path)
    out = {"pages": pages, "head_raw": raw_head(path)}
    sys.stdout.write("\n" + json.dumps(out, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    main()
