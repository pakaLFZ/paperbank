"""The text reader's child process: its answer is one JSON line, whatever characters the paper holds."""

import json
import subprocess

from paperbank import pdftext


def test_line_separators_inside_a_paper_do_not_cut_the_answer(monkeypatch):
    page = "first\u2028second\u2029third\x85fourth"
    answer = {
        "pages": [page],
        "head_raw": page,
    }

    def child(*args, **kwargs):
        return subprocess.CompletedProcess(args, 0, stdout="\n" + json.dumps(answer, ensure_ascii=False) + "\n", stderr="")

    monkeypatch.setattr(pdftext, "require", lambda engine: None)
    monkeypatch.setattr(pdftext.subprocess, "run", child)
    assert pdftext.extract("paper.pdf", "pymupdf", 10, 1) == ([page], page)
