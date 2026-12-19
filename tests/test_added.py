import json
import os

from paperbank.added import added_at


def test_added_is_the_first_event_and_follows_the_file(tmp_path):
    folder = tmp_path / "ab" / "abcd"
    folder.mkdir(parents=True)
    assert added_at(folder) is None
    assert added_at(None) is None
    events = folder / "events.jsonl"
    events.write_text("not json\n" + json.dumps({"action": "added", "at": "2026-10-27T14:30:07+08:00"}) + "\n" + json.dumps({"action": "analysed", "at": "2026-10-28T09:00:00+08:00"}) + "\n")
    assert added_at(folder) == "2026-10-27T14:30:07+08:00"
    events.write_text(json.dumps({"action": "added", "at": "2026-12-01T08:00:00+08:00"}) + "\n")
    os.utime(events, (1, 1))
    assert added_at(folder) == "2026-12-01T08:00:00+08:00"
