"""`paperbank skill`: the agent guide the command prints, the one text of skills/paperbank/SKILL.md."""
import json
import re
import subprocess
import sys
from pathlib import Path

from paperbank import skill
from paperbank.cli import mcp
from paperbank.cli.main import parser

SOURCE = Path(__file__).parents[1] / "skills" / "paperbank" / "SKILL.md"
COMMANDS = ("filter", "search", "schema query", "read", "cite", "show", "open", "refs", "openalex search", "openalex cites", "openalex refs", "openalex find",
            "request add", "request list", "request open", "request watch", "notes watch", "notes search", "notes show", "notes reply", "notes export", "notes highlight",
            "viewing", "invite", "folder list", "folder file", "folder apply", "folder make", "folder rename", "folder unfile", "topics", "links list",
            "links missing", "links add", "links remove", "links place", "links apply", "zotero import", "zotero export", "ingest --analyse",
            "review list", "review reopen", "review resolve", "analyse --pending", "doctor")


def run(*argv):
    return subprocess.run([sys.executable, "-m", "paperbank.cli.main", *argv], capture_output=True, text=True, encoding="utf-8", timeout=120)


def test_the_package_carries_the_skill_file_itself():
    assert skill.GUIDE.read_bytes() == SOURCE.read_bytes(), "cp skills/paperbank/SKILL.md src/paperbank/skill.md"
    assert SOURCE.read_text(encoding="utf-8").isascii()


def test_the_start_is_short_and_names_every_topic():
    start, everything = skill.text(), skill.text("all")
    topics = re.findall(r"^## ([a-z-]+): ", everything, re.MULTILINE)
    assert start.startswith("# paperbank\n") and len(start.encode()) <= 8192
    assert re.findall(r"^\| `([a-z-]+)` \|", start, re.MULTILINE) == topics and len(topics) > 5
    assert set(skill.TOPIC_OF.values()) == set(topics)
    for topic in topics:
        assert skill.text(topic).startswith(f"## {topic}: ") and skill.text(topic).strip() in everything


def test_all_holds_every_command_and_only_real_ones():
    everything = skill.text("all")
    assert [each for each in COMMANDS if f"paperbank {each}" not in everything] == []
    verbs = next(action.choices for action in parser()._actions if action.dest == "command")
    named = re.findall(r"(?:^    |`)paperbank ([a-z][a-z-]*)", everything, re.MULTILINE)
    assert set(named) <= set(verbs)


def test_the_command_prints_it_as_plain_text():
    assert run("skill").stdout == skill.text()
    assert run("skill", "links").stdout == skill.text("links")
    refused = run("skill", "nope")
    assert refused.returncode == 2 and "notes, openalex" in refused.stdout
    assert skill.FIRST in run("--help").stdout.splitlines()[:3]


def test_a_refusal_names_its_topic_beside_the_clean_envelope(lib):
    refused = run("review", "resolve", "f" * 12, "--doi", "10.1234/alpha")
    assert refused.returncode == 2 and json.loads(refused.stdout)["ok"] is False
    assert refused.stderr == "Guide: paperbank skill ingest\n"


def test_an_mcp_agent_is_told_too():
    asked = {
        "jsonrpc": "2.0",
        "id": 1,
        "method": "initialize",
    }
    assert skill.FIRST in mcp.answer(asked)["result"]["instructions"]
