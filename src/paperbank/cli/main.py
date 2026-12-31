"""paperbank command line. Every command prints one JSON envelope on stdout; `open` and `request open` run by a person in a terminal print the links and plain lines instead.

    {"ok": true,  "command": ..., "data": ..., "warnings": [...]}
    {"ok": false, "command": ..., "error": {"code", "missing", "fix"}}   exit status 2

Nothing prompts. JSON arguments take a literal, @file, or - for stdin.
With no command, paperbank opens the reader in your browser: search, read and annotate papers, review notes.
"""

from __future__ import annotations

import argparse
import sys

from .. import __version__, citestyles, skill
from ..refusal import Refusal
from . import attention, bundles, connect, curate, find, folder, ideas, library, links, literature, mcp, notes, requests, terminal, topics, zotero
from .envelope import emit, refuse

EPILOG = """examples:
  paperbank                                 # the reader, in your browser
  paperbank connect me@cluster.example.org  # on your laptop: the reader on that ssh host, in this browser
  paperbank notes search 'breathing' --commented
  paperbank notes watch
  paperbank topics
  paperbank folder file 'Batteries/Cathodes' 3fa9c1 77be02
  paperbank pin 3fa9c1
  paperbank init --root /data/papers --mailto me@example.org
  paperbank ingest --analyse
  paperbank filter --query '{"author": "Kitagawa", "year": {"gte": 2015}}' --json id,title,year
  paperbank search 'linker rotation barrier' --limit 10
  paperbank search 'Al(HCOO)3' --exact
  paperbank read 3fa9c1 --pages 1-4
  paperbank open 3fa9c1 --page 4            # in the desktop app when one is connected, else your browser
  ssh fornax paperbank mcp                  # the CLI as MCP tools for an agent on another machine
  paperbank cite 3fa9c1 --as bibtex
  paperbank analyse --pending --jobs 16
  paperbank ideas list --query '{"gap": "G3"}'
  paperbank ideas novelty I03 --limit 8
  paperbank openalex search 'Voronoi diagram of spheres voids' 'beta-complex cavities' --grep 'void|channel'
  paperbank openalex cites 10.1088/0953-8984/5/32/001 --json id,year,title,paperbank
  paperbank request add W1975254742 10.1002/jcc.20369 --batch voronoi-cavities --reason 'S-network origin'
  paperbank request open --batch voronoi-cavities
  paperbank request watch --batch voronoi-cavities --settle 300
  paperbank schema analysis
"""


def output_options(p: argparse.ArgumentParser, default) -> None:
    p.add_argument("--format", choices=("json", "pretty"), default=default, help="pretty indents the JSON")
    p.add_argument("--json", dest="fields", default=None if default == "json" else argparse.SUPPRESS,
                   help="comma-separated fields to keep in list results, e.g. id,title,year")


def parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog="paperbank", usage=f"paperbank [command] [options]\n{skill.FIRST}", description=__doc__, epilog=EPILOG,
                                formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--version", action="version", version=__version__)
    output_options(p, "json")
    common = argparse.ArgumentParser(add_help=False)
    output_options(common, argparse.SUPPRESS)
    sub = p.add_subparsers(dest="command", prog="paperbank")
    real_add = sub.add_parser
    sub.add_parser = lambda name, **kw: real_add(name, parents=[common], **kw)

    s = sub.add_parser("skill", help="what an agent needs to use paperbank, as plain text: the start with its topics, one topic, or all")
    s.add_argument("topic", nargs="?")
    s.set_defaults(run=lambda args: print(skill.text(args.topic), end="") or 0)

    s = sub.add_parser("init", help="create the data root layout and write the config")
    s.add_argument("--root", required=True)
    s.add_argument("--mailto", help="contact address sent to Crossref")
    s.set_defaults(run=library.cmd_init)

    s = sub.add_parser("ingest", help="file every complete PDF in inbox/; --analyse then analyses every pending paper")
    s.add_argument("--dry-run", action="store_true")
    s.add_argument("--analyse", action="store_true", help="run `analyse --pending` after filing")
    s.add_argument("--jobs", type=int, help="analysis sessions at once with --analyse (default: pi.jobs)")
    s.add_argument("--file-jobs", type=int, help="papers read and looked up at once while filing (default: ingest_jobs in the config)")
    s.set_defaults(run=library.cmd_ingest)

    s = sub.add_parser("show", help="record, analysis and tags of one paper")
    s.add_argument("id")
    s.set_defaults(run=library.cmd_show)

    s = sub.add_parser("read", help="page-tagged text within a byte budget; follow 'next' to the end")
    s.add_argument("id")
    s.add_argument("--pages", required=True, help="3-5, 7, or a continuation like 7:2")
    s.add_argument("--max-bytes", type=int)
    s.set_defaults(run=library.cmd_read)

    s = sub.add_parser("figure", help="PNG of a page, or of one figure on it (--figure N): the drawings above its caption")
    s.add_argument("id")
    s.add_argument("--page", type=int, required=True)
    s.add_argument("--figure", type=int, help="crop to Figure N on that page")
    s.add_argument("--dpi", type=int, default=200)
    s.add_argument("--out", help="PNG path (default <root>/shots/<id8>_p<page>[_fig<N>].png)")
    s.set_defaults(run=library.cmd_figure)

    s = sub.add_parser("search", help="ranked full-text search")
    s.add_argument("text")
    s.add_argument("--in", dest="in_", choices=("pages", "meta", "claims"), default="pages")
    s.add_argument("--where", help="filter JSON (see: paperbank schema query)")
    s.add_argument("--exact", action="store_true", help="substring match, for formulas and codes")
    s.add_argument("--limit", type=int, default=20)
    s.set_defaults(run=find.cmd_search)

    s = sub.add_parser("filter", help="structured query over records and analyses")
    s.add_argument("--query", required=True, help="filter JSON (see: paperbank schema query)")
    s.add_argument("--limit", type=int, default=200)
    s.set_defaults(run=find.cmd_filter)

    s = sub.add_parser("cite", help="citations derived from the stored CSL-JSON")
    s.add_argument("ids", nargs="*")
    s.add_argument("--query", help="filter JSON instead of ids")
    s.add_argument("--as", dest="as_", choices=("csl-json", "bibtex", "ris", "text"), default="bibtex")
    s.add_argument("--style", default=citestyles.DEFAULT, choices=list(citestyles.STYLES), help="citation style for --as text")
    s.set_defaults(run=find.cmd_cite)

    s = sub.add_parser("refs", help="references of a paper that are in the library, and papers citing it")
    s.add_argument("id")
    s.set_defaults(run=find.cmd_refs)

    s = sub.add_parser("tags", help="list | add <id> <tag> | remove <id> <tag> | promote [--apply]")
    s.add_argument("action", choices=("list", "add", "remove", "promote"))
    s.add_argument("id", nargs="?")
    s.add_argument("tag", nargs="?")
    s.add_argument("--apply", action="store_true")
    s.set_defaults(run=find.cmd_tags)

    s = sub.add_parser("analyse", help="one pi agent session per paper, verified by code")
    s.add_argument("ids", nargs="*")
    group = s.add_mutually_exclusive_group()
    for mode in ("pending", "stale", "parked"):
        group.add_argument(f"--{mode}", dest="select", action="store_const", const=mode)
    s.add_argument("--jobs", type=int)
    s.add_argument("--limit", type=int)
    s.set_defaults(run=curate.cmd_analyse)

    s = sub.add_parser("ideas", help="add | update <id> | show <id> | list | gap list|add | relate | relations | novelty <id> | import-wiki <dir>")
    s.add_argument("action", choices=("add", "update", "show", "list", "gap", "relate", "relations", "novelty",
                                      "import-wiki"))
    s.add_argument("target", nargs="?", help="idea slug, gap sub-action, or wiki folder")
    s.add_argument("--query", help="JSON: the idea, the changes, the filter, the gap or the relation")
    s.add_argument("--event", help="history label for an update, e.g. validated")
    s.add_argument("--limit", type=int, default=10)
    s.set_defaults(run=ideas.cmd_ideas)

    s = sub.add_parser("openalex", help="search | cites | refs | find: works outside the library, with abstracts; logged to <root>/openalex")
    s.add_argument("action", choices=literature.ACTIONS)
    s.add_argument("terms", nargs="*", help="queries (search), or OpenAlex ids, DOIs or titles (cites, refs, find)")
    s.add_argument("--grep", help="keep works whose title or abstract matches this regex, case-insensitive")
    s.add_argument("--per-query", type=int, default=25, help="works per query for search")
    s.add_argument("--year-from", type=int, help="search only works published from this year")
    s.add_argument("--limit", type=int, default=1000, help="most citing works per seed for cites")
    s.add_argument("--no-log", action="store_true", help="do not record this run under <root>/openalex")
    s.set_defaults(run=literature.cmd_openalex)

    s = sub.add_parser("request", help="add | list | open | watch | drop: papers wanted in the library, in named batches; open shows their publisher pages in your browser through VS Code or your ssh session; watch prints a line as each one is filed and ends when the batch is filled")
    s.add_argument("action", choices=requests.ACTIONS)
    s.add_argument("works", nargs="*", help="OpenAlex ids, DOIs or titles (add, drop)")
    s.add_argument("--batch", help="batch name (required except for list and watch)")
    s.add_argument("--reason", help="why these papers are wanted (add)")
    s.add_argument("--note", help="what the batch is for (add)")
    s.add_argument("--limit", type=int, default=50, help="most pages to open at once (open)")
    s.add_argument("--settle", type=float, metavar="SECONDS", help="watch: also end once papers have arrived and none more for this long")
    s.set_defaults(run=requests.cmd_request)

    s = sub.add_parser("review", help="list | resolve <id> --doi X | resolve <id> --supplement-of <library id> | resolve <id> --no-doi --title T --author A --year Y | discard <id> --confirm | reopen <library id>: move a paper filed under a wrong DOI back to review/, then resolve it")
    s.add_argument("action", choices=("list", "resolve", "discard", "reopen"))
    s.add_argument("id", nargs="?", help="a review id (resolve, discard) or a library id (reopen)")
    s.add_argument("--doi", help="requeue under this DOI; the next ingest files it")
    s.add_argument("--supplement-of", dest="supplement_of", metavar="LIBRARY_ID",
                   help="requeue as a supplement (SI, ESI, Supplementary Materials) of this library article; the next ingest files it under the article")
    s.add_argument("--confirm", action="store_true")
    s.add_argument("--no-doi", action="store_true",
                   help="file it now, without a DOI, under the metadata below (a manual, thesis, report, book, lecture or any other kind)")
    s.add_argument("--title", help="with --no-doi: the document's own title")
    s.add_argument("--author", action="append", help="with --no-doi: 'Given Family' or 'Family, Given'; repeat in order; omitted: no author")
    s.add_argument("--year", type=int, help="with --no-doi: year issued")
    s.add_argument("--kind",
                   help="with --no-doi: thesis, report or book keep that CSL type; any other kind (manual, lecture, ...) is CSL type document with the kind as genre; omitted: document")
    s.add_argument("--version", help="with --no-doi: version (a book's edition)")
    s.add_argument("--url", help="with --no-doi: where the document is published")
    s.add_argument("--publisher", help="with --no-doi: publisher, or a thesis's university")
    s.set_defaults(run=curate.cmd_review)

    s = sub.add_parser("link-si", help="mark a library item as Supporting Information of a parent")
    s.add_argument("si")
    s.add_argument("parent")
    s.set_defaults(run=curate.cmd_link_si)

    s = sub.add_parser("reindex", help="bring index.db in line with the library folders")
    s.add_argument("--full", action="store_true")
    s.set_defaults(run=library.cmd_reindex)

    s = sub.add_parser("backup", help="write per-paper metadata JSON and a manifest to a folder")
    s.add_argument("--to", required=True)
    s.set_defaults(run=library.cmd_backup)

    s = sub.add_parser("doctor", help="check config, engines, network, index and leftovers")
    s.set_defaults(run=library.cmd_doctor)

    s = sub.add_parser("update", help="bring this paperbank up to the newest on GitHub (a git checkout is fast-forwarded, an editable install left alone); --restart then restarts the reader")
    s.add_argument("--restart", action="store_true", help="stop the running reader and start it again on the new code")
    s.set_defaults(run=library.cmd_update)

    s = sub.add_parser("serve", help="read-only web view on 127.0.0.1")
    s.add_argument("--port", type=int)
    s.add_argument("--ensure", action="store_true", help="start in the background unless already running")
    s.add_argument("--for-app", help=argparse.SUPPRESS)  # what the desktop app asks on an ssh host (hosting.py)
    s.set_defaults(run=library.cmd_serve)

    s = sub.add_parser("open", help="open the reader, or one paper in it, in your browser through VS Code or your ssh session (starts serve if needed)")
    s.add_argument("id", nargs="?")
    s.add_argument("--page", type=int, help="open at this page")
    s.add_argument("--note", help="open at this note (its id) and show it")
    s.add_argument("--port", type=int)
    s.set_defaults(run=library.cmd_open)

    s = sub.add_parser("mcp", help="an MCP server on stdin/stdout: the CLI verbs as tools (over ssh: ssh <host> paperbank mcp)")
    s.set_defaults(run=mcp.cmd_mcp)

    s = sub.add_parser("connect", help="on your own machine: start or find the reader on an ssh host, forward its port here and open it in this machine's browser (no VS Code)")
    s.add_argument("host", help="the ssh host, as you would give it to ssh (user@host or a ~/.ssh/config name)")
    s.add_argument("--port", type=int, help="the reader's port on the host (default: the host's config)")
    s.add_argument("--local-port", type=int, help="the port on this machine (default: the host's port, else a free one)")
    s.add_argument("--no-open", action="store_true", help="print the address, open no browser")
    s.set_defaults(run=connect.cmd_connect)

    notes.add_parser(sub)
    attention.add_parser(sub)
    bundles.add_parser(sub)
    topics.add_parser(sub)
    folder.add_parser(sub)
    links.add_parser(sub)
    zotero.add_parser(sub)

    s = sub.add_parser("schema", help="print a JSON Schema: analysis | record | envelope | query | policy | idea | gap | relation")
    s.add_argument("name")
    s.set_defaults(run=curate.cmd_schema)
    return p


def main(argv: list[str] | None = None) -> int:
    args = parser().parse_args(argv)
    if args.command is None:
        print(skill.FIRST, file=sys.stderr)
        args = parser().parse_args(["open", *(sys.argv[1:] if argv is None else argv)])
    fields = [f.strip() for f in args.fields.split(",")] if args.fields else None
    if args.command in ("connect", "mcp", "skill"):
        try:
            return args.run(args)
        except Refusal as refusal:
            return terminal.say_refused(refusal)
    person = terminal.wanted(args)
    try:
        data = args.run(args)
    except Refusal as refusal:
        sys.stderr.write(skill.pointer(args.command))
        return terminal.say_refused(refusal) if person else refuse(args.command, refusal, args.format)
    return terminal.say_done(data) if person else emit(args.command, data, [], args.format, fields)


if __name__ == "__main__":
    sys.exit(main())
