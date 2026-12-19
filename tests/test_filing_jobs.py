"""Filing workers (Settings): how many dropped papers are read and looked up at once, kept per library."""

import pytest

from paperbank.notes.db import Notes
from paperbank.notes.dropin import filing_jobs, set_filing_jobs
from paperbank.refusal import Refusal
from test_cli import ALPHA, run


def test_filing_workers_are_kept_per_library_and_checked(lib):
    notes = Notes(lib.root / "notes")
    assert filing_jobs(lib, notes) is None
    set_filing_jobs(notes, 3)
    assert filing_jobs(lib) == 3
    for wrong in (0, 17, "4", 2.5):
        with pytest.raises(Refusal):
            set_filing_jobs(notes, wrong)
    assert filing_jobs(lib) == 3


def test_ingest_files_with_the_workers_asked_for(lib, drop):
    drop("alpha", [ALPHA, "The uptake is large."])
    code, body = run("ingest", "--file-jobs", "2")
    assert code == 0 and body["data"]["counts"] == {"added": 1}
