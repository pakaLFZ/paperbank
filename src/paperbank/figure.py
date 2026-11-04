"""A PNG of one page of a paper, or of one figure on it: the drawings and images above that figure's caption."""

from __future__ import annotations

import re
from pathlib import Path

from .refusal import Refusal

MARGIN = 6.0
CAPTION = re.compile(r"^\s*(?:Extended\s+Data\s+)?(?:Figure|Fig\.?|Scheme)\s*(\d+)\b", re.I)


def text_lines(page) -> list:
    """Every text line as a (Rect, text) pair, in reading order."""
    import pymupdf

    out = []
    for block in page.get_text("dict")["blocks"]:
        if block.get("type") != 0:
            continue
        for line in block["lines"]:
            out.append((pymupdf.Rect(line["bbox"]), "".join(span["text"] for span in line["spans"])))
    return out


def caption_lines(page, number: int) -> list:
    """Rects of the lines that start with the caption label 'Figure N' / 'Fig. N' / 'Scheme N'."""
    return [rect for rect, text in text_lines(page) if (m := CAPTION.match(text)) and int(m.group(1)) == number]


def marks(page) -> list:
    """Images and drawn shapes, without those in the page's header and footer bands (rules, journal tabs)."""
    import pymupdf

    found = [pymupdf.Rect(info["bbox"]) for info in page.get_image_info()]
    found += [pymupdf.Rect(drawing["rect"]) for drawing in page.get_drawings()]
    band = 0.08 * page.rect.height
    return [r for r in found if r.width * r.height > 4 and band < r.y1 and r.y0 < page.rect.height - band
            and not (r.height < 3 and r.width > 0.6 * page.rect.width)]


def figure_clip(page, number: int):
    """The figure above caption `number`: the marks in its column with no text between them and the caption."""
    import pymupdf

    lines = text_lines(page)
    all_marks = marks(page)
    for cap in caption_lines(page, number):
        attached = []
        for m in all_marks:
            if m.y1 > cap.y0 + 1:
                continue
            if any(t.y1 >= m.y1 - 1 and t.x1 > m.x0 - 5 and t.x0 < m.x1 + 5 for t, _ in lines if t.y0 < cap.y0):
                continue
            attached.append(m)
        if not attached:
            continue
        region = attached[0]
        for m in attached[1:]:
            region |= m
        span = region | cap
        cap_rect = cap
        prev = cap
        for r, _ in sorted(lines, key=lambda x: x[0].y0):
            if r.y0 <= cap.y0 or not (r.x1 > span.x0 - 5 and r.x0 < span.x1 + 5):
                continue
            if r.y0 - prev.y1 > cap.y1 - cap.y0:
                break
            cap_rect |= r
            prev = r
        region |= cap_rect
        floor = 0.0
        for t, _ in lines:
            if t.y1 <= region.y0 and t.x1 > region.x0 - 5 and t.x0 < region.x1 + 5:
                floor = max(floor, t.y1)
        clip = (region + (-MARGIN, -MARGIN, MARGIN, MARGIN)) & page.rect
        if clip.y0 < floor:
            clip = pymupdf.Rect(clip.x0, floor, clip.x1, clip.y1)
        return clip
    return None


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
