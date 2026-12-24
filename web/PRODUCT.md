# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

delegated: React, Vite, Tailwind, Radix and lucide, as in folio's editor; pdf.js renders the PDF, CodeMirror edits Markdown. Built into `src/paperbank/web`, served by `paperbank serve`.

## Users

One researcher (materials science) reading the papers in their own paperbank library, on a laptop or external monitor, reached through VS Code from a cluster login node. Long reading sessions, day and evening. (From the brief, 2026-11-28.)

## Product Purpose

Search the library, read a paper, mark it (highlight, underline, draw, mark an area, write on the page, pin a comment) and come back later to search, list and read those notes as cards that each carry their reference. Agents can follow and answer the notes, but the notes are written for the human to read.

## Positioning

The library, the reader and the notes are one place: no export from a reader into a notes app, and every note keeps its paper and page (the complaint most often made about Zotero, Mendeley and PDF Expert workflows: highlights trapped in files, notes lost between apps).

## Constraints

- Minimal: no subtitles, no counts beside items, one title line per item (user, 2026-11-28).
- Chrome follows folio's cavitas material; the reader's own marker colours are the only colour, besides the muted colours of the groups on the Links map (user, 2026-12-25).
- The PDF is never modified: its sha256 is its identity. Marks live in notes.db; a marked copy is an export.
- No native `title` tooltips; drawn tooltips only.
