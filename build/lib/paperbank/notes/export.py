"""A paper's notes as Markdown, in page order: each quote with its reference, the comment, the thread and the tags."""

from __future__ import annotations

from .db import Notes
from .routes import paper_rows


def export_markdown(notes: Notes, conn, paper: str) -> str:
    summary = paper_rows(conn, "id = ?", (paper,))[0]
    lines = [f"# {summary['title']}", "", f"{summary['label']}, {summary['container'] or ''}".rstrip(", "), ""]
    for note in notes.search(paper=paper, limit=10000):
        lines.append(f"## p. {note['page']}")
        lines.append("")
        if note["quote"]:
            lines.append("> " + note["quote"].replace("\n", "\n> "))
            lines.append(f"> ({summary['label']}, p. {note['page']})")
            lines.append("")
        if note["body"]:
            lines.append(note["body"])
            lines.append("")
        for message in notes.get(note["id"])["messages"]:
            lines.append(f"**{message['author']}:** {message['body']}")
            lines.append("")
        if note["tags"]:
            lines.append(" ".join("#" + t for t in note["tags"]))
            lines.append("")
    return "\n".join(lines)
