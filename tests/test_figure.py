import pymupdf

from paperbank.figure import shot


def test_figure_crop_is_the_drawing_above_its_caption_in_its_column(tmp_path):
    pdf = tmp_path / "paper.pdf"
    doc = pymupdf.open()
    page = doc.new_page(width=600, height=800)
    page.draw_line((40, 60), (560, 60))
    page.insert_textbox((40, 100, 290, 400), "Body text in the left column. Fig. 2 shows the workflow.", fontsize=10)
    page.draw_rect((330, 120, 560, 300), fill=(0, 0, 1))
    page.insert_textbox((320, 310, 570, 350), "Fig. 2 Workflow of the method.", fontsize=10)
    doc.save(pdf)

    out = shot(pdf, 1, tmp_path / "fig.png", 72, 2)

    x0, y0, x1, y1 = out["clip"]
    assert 310 <= x0 <= 330 and 110 <= y0 <= 120 and x1 >= 560 and y1 >= 310
    assert (tmp_path / "fig.png").stat().st_size > 0


def test_full_width_grid_figure_with_caption_in_left_column(tmp_path):
    pdf = tmp_path / "paper.pdf"
    doc = pymupdf.open()
    page = doc.new_page(width=600, height=800)
    page.draw_rect((40, 180, 200, 280), fill=(0, 0, 1))
    page.draw_rect((210, 180, 290, 280), fill=(0, 0, 1))
    page.draw_rect((320, 180, 560, 280), fill=(0, 0, 1))
    page.insert_textbox((40, 300, 290, 360), "Fig. 1. Grid of panels.", fontsize=10)
    doc.save(pdf)

    out = shot(pdf, 1, tmp_path / "fig.png", 72, 1)

    x0, y0, x1, y1 = out["clip"]
    assert x0 <= 40 and x1 >= 560 and y0 <= 185 and y1 >= 300


def test_column_figure_below_a_full_width_figure_stays_in_its_column(tmp_path):
    pdf = tmp_path / "paper.pdf"
    doc = pymupdf.open()
    page = doc.new_page(width=600, height=800)
    page.draw_rect((60, 60, 540, 200), fill=(0, 0, 1))
    page.insert_textbox((60, 210, 540, 240), "Figure 3. Full width figure.", fontsize=10)
    page.insert_textbox((60, 250, 290, 300), "Table 1. Some data.", fontsize=10)
    page.draw_rect((60, 350, 290, 420), fill=(0, 0, 1))
    page.insert_textbox((60, 430, 290, 460), "Figure 4. Column figure.", fontsize=10)
    doc.save(pdf)

    out = shot(pdf, 1, tmp_path / "fig.png", 72, 4)

    x0, y0, x1, y1 = out["clip"]
    assert y0 >= 300 and x1 <= 310 and x0 <= 70 and y1 >= 430


def test_right_column_figure_with_caption_below(tmp_path):
    pdf = tmp_path / "paper.pdf"
    doc = pymupdf.open()
    page = doc.new_page(width=600, height=800)
    page.draw_rect((60, 100, 290, 240), fill=(0, 0, 1))
    page.draw_rect((320, 100, 560, 240), fill=(0, 0, 1))
    page.insert_textbox((60, 260, 290, 300), "Figure 2. Left column figure caption.", fontsize=10)
    page.insert_textbox((320, 265, 560, 305), "Figure 3. Right column figure caption.", fontsize=10)
    doc.save(pdf)

    out = shot(pdf, 1, tmp_path / "fig.png", 72, 3)

    x0, y0, x1, y1 = out["clip"]
    assert x0 >= 310 and x1 >= 560 and y0 <= 105 and y1 >= 265
