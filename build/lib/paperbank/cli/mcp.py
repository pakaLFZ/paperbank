"""`paperbank mcp`: the CLI verbs as MCP tools, on stdin/stdout (JSON-RPC 2.0, one message per line).

An agent on this machine starts it as `paperbank mcp`; an agent on another machine as `ssh <host> paperbank mcp`. Every
tool runs the CLI itself in a child process (`python -m paperbank.cli.main <verb> ...`) and answers with the JSON envelope
the CLI printed, so a tool and a command never differ. `paperbank` takes any verb's arguments for what has no tool of its own.
"""

from __future__ import annotations

import json
import subprocess
import sys

from .. import __version__, skill
from ..portable import utf8_env

PROTOCOL = "2025-06-18"
TIMEOUT_S = 1800

S = {"type": "string"}
I = {"type": "integer"}
B = {"type": "boolean"}
PAIR = {"type": "object", "properties": {"from": S, "to": S, "label": S}, "required": ["from", "to"]}


def tool(name: str, description: str, properties: dict, required: tuple = ()) -> dict:
    return {"name": name, "description": description,
            "inputSchema": {"type": "object", "properties": properties, "required": list(required)}}


TOOLS = [
    tool("search", "Ranked full-text search of the library's pages; exact=true for a substring (formulas, codes); within: pages | meta | claims.",
         {"query": S, "within": S, "exact": B, "limit": I}, ("query",)),
    tool("filter", "Papers matching a structured query, e.g. {\"author\": \"Kitagawa\", \"year\": {\"gte\": 2015}}; fields: comma-separated, e.g. id,title,year.",
         {"query": {"type": "object"}, "fields": S}, ("query",)),
    tool("show", "One paper's registry record, analysis (claims and measurements with page quotes) and tags.", {"id": S}, ("id",)),
    tool("read", "A paper's page-tagged text, at most 40 KB a call; call again with the answer's next pages until next is null.",
         {"id": S, "pages": S}, ("id", "pages")),
    tool("cite", "Citations of papers: as bibtex | ris | csl-json | text.", {"ids": {"type": "array", "items": S}, "as": S}, ("ids",)),
    tool("refs", "A paper's references that are in the library, and library papers citing it.", {"id": S}, ("id",)),
    tool("open", "Take the user's reader (the desktop app when one is connected, else their browser) to a paper, a page or a note.",
         {"id": S, "page": I, "note": S}),
    tool("viewing", "The paper and page the user has open in the reader, and the words they selected.", {}),
    tool("invite", "Ask the user, by a notification in the reader, to look at a sentence (copied from read) or a page; Show me scrolls there.",
         {"paper": S, "sentence": S, "page": I, "text": S}, ("paper",)),
    tool("notes_search", "The user's notes and threads matching words, optionally one paper's or only commented ones.",
         {"words": S, "paper": S, "commented": B, "limit": I}),
    tool("notes_show", "One note: its quote, comment, reference and whole thread.", {"id": S}, ("id",)),
    tool("notes_reply", "Answer in a note's thread; the user sees it at once.", {"id": S, "text": S}, ("id", "text")),
    tool("notes_highlight", "Highlight a paper's sentences, each exactly as read printed it; a comment says why they matter.",
         {"paper": S, "sentences": {"type": "array", "items": S}, "page": I, "comment": S}, ("paper", "sentences")),
    tool("notes_export", "A paper's notes as Markdown with references.", {"paper": S}, ("paper",)),
    tool("folder_list", "The user's own topic folders with their papers, and `unfiled`: the papers filed nowhere yet (id, title, year, tags), which the Topics page sorts automatically.", {}),
    tool("folder_file", "File papers in a topic folder, made as needed; levels are joined by '/', e.g. Batteries/Cathodes. A paper already filed moves.",
         {"folder": S, "ids": {"type": "array", "items": S}}, ("folder", "ids")),
    tool("folder_apply", "Classify many papers at once: tree is {\"Batteries\": {\"Cathodes\": [ids]}, \"Reviews\": [ids]}; replace=true first drops every earlier filing, the user's own included.",
         {"tree": {"type": "object"}, "replace": B}, ("tree",)),
    tool("links_list", "Which library papers cite each other: every link (from cites to) with how it was found (list, text with the page, or hand), the clusters, and the papers linked to none; with id, one paper's links.", {"id": S}),
    tool("links_missing", "Works the library cites but does not hold, the most cited first (doi, title, author, year, cited_by); with id, only those one paper cites. To get them: paperbank request add, then request open.", {"id": S, "limit": I}),
    tool("links_add", "Join two library papers on the Links map (from cites, or builds on, to), or put a label on a link that was found. label: a few words on why.",
         {"from": S, "to": S, "label": S}, ("from", "to")),
    tool("links_apply", "Edit the Links map, many changes at once, all or none: link joins or labels pairs, cut takes hand-made links away and hides wrongly found ones, clear brings a hidden one back, place puts papers at [x, y] (0, 0 is the middle; about 60 is one link's length) or, with null, lets them move. The answer's undo takes it back.",
         {"link": {"type": "array", "items": PAIR}, "cut": {"type": "array", "items": PAIR}, "clear": {"type": "array", "items": PAIR}, "place": {"type": "object"}}),
    tool("zotero_import", "File every PDF of the user's Zotero library into paperbank with its highlights, comments, drawings and notes; Zotero is only read. folder: Zotero's data directory on this machine (default ~/Zotero). Importing again adds nothing twice.",
         {"folder": S}),
    tool("zotero_export", "Write papers (all when ids is empty) with their marks and notes into a zip Zotero imports: unzip, then in Zotero File, Import..., paperbank.ris.",
         {"out": S, "ids": {"type": "array", "items": S}}, ("out",)),
    tool("paperbank", "Any other paperbank command, as its arguments after `paperbank`, e.g. [\"tags\", \"list\"] or [\"review\", \"list\"].",
         {"args": {"type": "array", "items": S}}, ("args",)),
]


def flag(argv: list[str], name: str, value) -> None:
    if value is True:
        argv.append(name)
    elif value not in (None, False, ""):
        argv += [name, str(value)]


def command(name: str, a: dict) -> list[str]:
    """The CLI arguments a tool call stands for."""
    if name == "search":
        argv = ["search", a["query"]]
        flag(argv, "--in", a.get("within"))
        flag(argv, "--exact", a.get("exact"))
        flag(argv, "--limit", a.get("limit"))
    elif name == "filter":
        argv = ["filter", "--query", json.dumps(a["query"])]
        flag(argv, "--json", a.get("fields"))
    elif name in ("show", "refs"):
        argv = [name, a["id"]]
    elif name == "read":
        argv = ["read", a["id"], "--pages", a["pages"]]
    elif name == "cite":
        argv = ["cite", *a["ids"], "--as", a.get("as") or "bibtex"]
    elif name == "open":
        argv = ["open", *([a["id"]] if a.get("id") else [])]
        flag(argv, "--page", a.get("page"))
        flag(argv, "--note", a.get("note"))
    elif name == "viewing":
        argv = ["viewing"]
    elif name == "invite":
        argv = ["invite", a["paper"], *([a["sentence"]] if a.get("sentence") else [])]
        flag(argv, "--page", a.get("page"))
        flag(argv, "--text", a.get("text"))
    elif name == "notes_search":
        argv = ["notes", "search", *([a["words"]] if a.get("words") else [])]
        flag(argv, "--paper", a.get("paper"))
        flag(argv, "--commented", a.get("commented"))
        flag(argv, "--limit", a.get("limit"))
    elif name == "notes_show":
        argv = ["notes", "show", a["id"]]
    elif name == "notes_reply":
        argv = ["notes", "reply", a["id"], a["text"]]
    elif name == "notes_highlight":
        argv = ["notes", "highlight", a["paper"], *a["sentences"]]
        flag(argv, "--page", a.get("page"))
        flag(argv, "--comment", a.get("comment"))
    elif name == "notes_export":
        argv = ["notes", "export", a["paper"]]
    elif name == "folder_list":
        argv = ["folder", "list"]
    elif name == "folder_file":
        argv = ["folder", "file", a["folder"], *a["ids"]]
    elif name == "folder_apply":
        a["tree"]
        argv = ["folder", "apply", "-"]
        flag(argv, "--replace", a.get("replace"))
    elif name == "links_list":
        argv = ["links", "list", *([a["id"]] if a.get("id") else [])]
    elif name == "links_missing":
        argv = ["links", "missing", *([a["id"]] if a.get("id") else [])]
        flag(argv, "--limit", a.get("limit"))
    elif name == "links_add":
        argv = ["links", "add", a["from"], a["to"]]
        flag(argv, "--label", a.get("label"))
    elif name == "links_apply":
        argv = ["links", "apply", "-"]
    elif name == "zotero_import":
        argv = ["zotero", "import"]
        flag(argv, "--from", a.get("folder"))
    elif name == "zotero_export":
        argv = ["zotero", "export", *(a.get("ids") or [])]
        flag(argv, "--out", a["out"])
    elif name == "paperbank":
        argv = [str(each) for each in a["args"]]
    else:
        raise KeyError(name)
    return argv


def piped(name: str, a: dict) -> str:
    """What the CLI reads on stdin: a whole library's tree, or its links, are longer than a command line may be."""
    if name == "links_apply":
        return json.dumps(a)
    return json.dumps(a["tree"]) if name == "folder_apply" else ""


def call(name: str, arguments: dict) -> dict:
    """Run the CLI for one tool call; its envelope is the answer, and a refusal or a failed run is an error result."""
    try:
        argv = command(name, arguments)
    except KeyError as missing:
        return {"content": [{"type": "text", "text": f"missing argument or unknown tool: {missing}"}], "isError": True}
    done = subprocess.run([sys.executable, "-m", "paperbank.cli.main", *argv], input=piped(name, arguments),
                          capture_output=True, text=True, encoding="utf-8", env=utf8_env(), timeout=TIMEOUT_S)
    text = done.stdout.strip() or done.stderr.strip() or f"exit {done.returncode}"
    return {"content": [{"type": "text", "text": text}], "isError": done.returncode != 0}


def answer(message: dict) -> dict | None:
    """The reply to one JSON-RPC message; None for a notification."""
    method, params = message.get("method"), message.get("params") or {}
    if "id" not in message:
        return None
    if method == "initialize":
        result = {"protocolVersion": params.get("protocolVersion") or PROTOCOL, "capabilities": {"tools": {"listChanged": False}},
                  "serverInfo": {"name": "paperbank", "version": __version__},
                  "instructions": f"{skill.FIRST} (the paperbank tool with [\"skill\"]); a topic follows as [\"skill\", \"<topic>\"]."}
    elif method == "ping":
        result = {}
    elif method == "tools/list":
        result = {"tools": TOOLS}
    elif method == "tools/call":
        result = call(str(params.get("name")), params.get("arguments") or {})
    else:
        return {"jsonrpc": "2.0", "id": message["id"], "error": {"code": -32601, "message": f"unknown method {method}"}}
    return {"jsonrpc": "2.0", "id": message["id"], "result": result}


def cmd_mcp(args) -> int:
    for line in sys.stdin:
        if not line.strip():
            continue
        try:
            message = json.loads(line)
        except ValueError:
            reply = {"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": "not JSON"}}
        else:
            reply = answer(message) if isinstance(message, dict) else None
        if reply is not None:
            sys.stdout.write(json.dumps(reply, ensure_ascii=False) + "\n")
            sys.stdout.flush()
    return 0
