"""A PNG of one page of a paper, or of one figure on it: the drawings and images above that figure's caption."""

from __future__ import annotations

import re
from pathlib import Path

from .refusal import Refusal

MARGIN = 6.0


def captions(page, number: int) -> list:
    pattern = re.compile(rf"^\s*(Extended Data\s+)?(Figure|Fig\.?|Scheme)\s*{number}\b", re.I)
    return [block[:4] for block in page.get_text("blocks") if pattern.match(block[4])]


def marks(page) -> list:
    """Images and drawn shapes, without those in the page's header and footer bands (rules, journal tabs)."""
    import pymupdf

    found = [pymupdf.Rect(info["bbox"]) for info in page.get_image_info()]
    found += [pymupdf.Rect(drawing["rect"]) for drawing in page.get_drawings()]
    band = 0.08 * page.rect.height
    return [r for r in found if r.width * r.height > 4 and band < r.y1 and r.y0 < page.rect.height - band
            and not (r.height < 3 and r.width > 0.6 * page.rect.width)]


def figure_clip(page, number: int):
    """The figure above caption `number`: the marks between it and the text above, in its column or the full width."""
    import pymupdf

    width = page.rect.width
    best = None
    for caption in captions(page, number):
        above = [r for r in marks(page) if r.y1 <= caption[1] + 1]
        if not above:
            continue
        gap = caption[1] - max(r.y1 for r in above)
        if gap > 60 or (best is not None and gap >= best[0]):
            continue
        half = (0, width / 2) if caption[0] < width / 2 else (width / 2, width)
        spans = any(r.x0 < width / 2 - 20 and r.x1 > width / 2 + 20 for r in above)
        column = (0, width) if spans or caption[2] - caption[0] > width / 2 else half
        kept = [r for r in above if r.x0 >= column[0] - 10 and r.x1 <= column[1] + 10]
        if kept:
            region = pymupdf.Rect(caption)
            for rect in kept:
                region |= rect
            best = (gap, region)
    if best is None:
        return None
    return (best[1] + (-MARGIN, -MARGIN, MARGIN, MARGIN)) & page.rect


def shot(pdf: Path, page_number: int, out: Path, dpi: int, figure: int | None) -> dict:
    import pymupdf

    with pymupdf.open(pdf) as doc:
        if not 1 <= page_number <= doc.page_count:
            raise Refusal("no_such_page", f"page {page_number} of {doc.page_count}", "paperbank show <id>  (page count)")
        page = doc[page_number - 1]
        clip = figure_clip(page, figure) if figure is not None else None
        if figure is not None and clip is None:
            raise Refusal("figure_not_found", f"a caption 'Figure {figure}' with drawings above it on page {page_number}",
                          f"paperbank search 'Figure {figure}' to find its page, or drop --figure for the whole page")
        out.parent.mkdir(parents=True, exist_ok=True)
        page.get_pixmap(dpi=dpi, clip=clip).save(out)
        return {"png": str(out), "page": page_number, "figure": figure,
                "clip": [round(v, 1) for v in clip] if clip is not None else None}
