"""A refusal names what is missing and the command that supplies it."""

from __future__ import annotations


class Refusal(Exception):
    def __init__(self, code: str, missing: str, fix: str, **given: object) -> None:
        super().__init__(f"{code}: {missing}")
        self.code = code
        self.missing = missing
        self.fix = fix
        self.given = given

    def as_dict(self) -> dict:
        error = {"code": self.code, "missing": self.missing, "fix": self.fix}
        error.update(self.given)
        return error
