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
