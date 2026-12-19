"""Policy fields added after libraries were made leave an older policy file, and its digest, as they were."""

import pytest

from paperbank import policy, schemas
from paperbank.store import write_json


def test_policy_fields_added_later_leave_an_older_policy_file_as_it_was(lib):
    older = dict(policy.DEFAULT_POLICY)
    for key in policy.LATER:
        older.pop(key)
    write_json(lib.policy_path, older)
    assert lib.policy() == older
    assert policy.digest(lib.policy()) == policy.digest(older)
    assert policy.setting(lib.policy(), "cited_title_words_min") == 4
    assert set(policy.LATER).isdisjoint(schemas.POLICY["required"])
    with pytest.raises(Exception):
        policy.check({key: value for key, value in older.items() if key != "title_match_min"})
