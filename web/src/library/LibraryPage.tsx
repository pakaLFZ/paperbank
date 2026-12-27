import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { api, onNoteEvent, type PageHit, type Paper } from "../api";
import { amend, cached, remember, type Found } from "./libraryCache";
import { onBack } from "../ui/banks";
import { onFiled } from "./inbox";
import { identifierIn } from "./identifier";
import { findIdentified } from "./findIdentified";
import { PaperRow, readSoon, rowDelay } from "./PaperRow";
import { DropSheet, Uploads } from "./Uploads";
import { SortMenu, sortPapers, useSort } from "./SortMenu";
import { go, linkClick, readHref } from "../nav";
import { SearchField, TopBar } from "../ui/TopBar";
import { Snippet } from "../ui/Snippet";
import { Spinner } from "../ui/Spinner";
import { useAutoPage } from "../ui/useAutoPage";
import { Scroller } from "../ui/Scroller";

/* Papers filed one after another tell of themselves one by one; the page asks once they pause this long. */
const SETTLE_MS = 300;

export function LibraryPage({ initial }: { initial: string }) {
  const [q, setQ] = useState(initial);
  const [found, setFound] = useState<Found | null>(() => cached(initial));
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(() => !cached(initial));
  const [again, setAgain] = useState(0);
  const [sort, setSort] = useSort();

  const scroller = useRef<HTMLDivElement>(null);
  const stood = useRef<{ row: Element; top: number } | null>(null);
  const asked = useRef(0);
  const shown = useRef(0);
  const now = useRef(q);
  now.current = q;

  /* An answer older than the one shown is dropped, and one that says the same draws nothing. */
  const load = useCallback((words: string) => {
    const turn = ++asked.current;
    return ask(words).then((answer) => {
      if (turn < shown.current) return;
      shown.current = turn;
      const before = cached(words);
      remember(words, answer);
      const wanted = words === now.current;
      if (wanted ? JSON.stringify(before) === JSON.stringify(answer) : cached(now.current)) return;
      stood.current = wanted && before ? firstRow(scroller.current) : null;
      setFound(answer);
    });
  }, []);

  /* The rows in view stay where they are when papers come or go above them. */
  useLayoutEffect(() => {
    const { row, top } = stood.current ?? {};
    stood.current = null;
    if (row?.isConnected) scroller.current!.scrollTop += row.getBoundingClientRect().top - top!;
  }, [found]);

  useEffect(() => {
    document.title = "Library";
    const known = cached(q);
    if (known) setFound(known);
    const timer = window.setTimeout(() => {
      go(q ? `/?q=${encodeURIComponent(q)}` : "/", true);
      setLoading(!known);
      load(q)
        .catch((reason: Error) => setError(reason.message))
        .finally(() => setLoading(false));
    }, q && !known ? 140 : 0);
    return () => window.clearTimeout(timer);
  }, [q, again, load]);

  useEffect(() => {
    if (!error) return;
    return onBack(() => {
      setError(null);
      setAgain((count) => count + 1);
    });
  }, [error]);

  useEffect(() => {
    let timer: number | undefined;
    const refresh = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void load(q).catch(() => undefined), SETTLE_MS);
    };
    const stops = [onFiled(refresh), onNoteEvent((event) => (event.kind === "library" || event.kind === "back") && refresh())];
    return () => {
      window.clearTimeout(timer);
      for (const stop of stops) stop();
    };
  }, [q, load]);

  /* A change on the page shows at once and is kept in every remembered answer. */
  const change = (edit: (was: Found) => Found) => {
    amend(edit);
    setFound((was) => was && edit(was));
  };

  const pages = useMemo(() => {
    const seen = new Set<string>();
    const kept: PageHit[] = [];
    for (const hit of found?.pages ?? []) {
      const key = `${hit.id}:${hit.page}`;
      if (!seen.has(key)) {
        seen.add(key);
        kept.push(hit);
      }
    }
    return kept;
  }, [found]);

  const update = (changed: Paper) =>
    change((was) => ({ ...was, papers: was.papers.map((each) => (each.id === changed.id ? { ...each, ...changed } : each)) }));
  const pinned = q ? [] : (found?.papers ?? []).filter((paper) => paper.pinned).sort((a, b) => (b.pinned ?? "").localeCompare(a.pinned ?? ""));
  const listed = (found?.papers ?? []).filter((paper) => q || !paper.pinned);
  const rest = useMemo(() => (q ? listed : sortPapers(listed, sort)), [found, q, sort]);
  const paging = useAutoPage(rest.length, q);
  const row = (paper: Paper, order: number) => (
    <PaperRow
      key={paper.id}
      order={order}
      paper={paper}
      onRenamed={(renamed) => update({ ...paper, title: renamed.title })}
      onPinned={update}
      onRemoved={() => change((was) => ({ papers: was.papers.filter((each) => each.id !== paper.id), pages: was.pages.filter((hit) => hit.id !== paper.id) }))}
    />
  );

  return (
    <Scroller ref={scroller} className="h-full [overflow-anchor:none]">
      <TopBar place="library" />
      <DropSheet />
      <main className="mx-auto box-content max-w-[860px] px-4 pb-24 pt-6 sm:px-6">
        <SearchField value={q} onChange={setQ} placeholder="Search titles, authors and the full text" />
        <Uploads />
        {error ? <p className="mt-8 text-[var(--color-danger)]">{error}</p> : null}
        <Spinner active={loading && !error} label={found ? "Searching" : "Loading the library"} className="mt-6" />
        {!loading && found && found.papers.length === 0 && pages.length === 0 ? (
          <p className="mt-10 text-center text-[var(--color-ink-faint)]">{q.trim() ? "Nothing matches." : "No papers yet."}</p>
        ) : null}
        {pinned.length > 0 ? (
          <section className="mt-6">
            <h2 className="mb-1 px-3 text-[12px] font-medium text-[var(--color-ink-faint)]">Pinned</h2>
            <ul>{pinned.map((paper, i) => row(paper, i))}</ul>
          </section>
        ) : null}
        {rest.length > 0 ? (
          <section className={pinned.length > 0 ? "mt-8" : "mt-6"}>
            {q ? (
              <h2 className="mb-1 px-3 text-[12px] font-medium text-[var(--color-ink-faint)]">Papers</h2>
            ) : (
              <div className="mb-1 flex items-center justify-between pl-3">
                <h2 className="text-[12px] font-medium text-[var(--color-ink-faint)]">Papers</h2>
                <SortMenu sort={sort} onChange={setSort} />
              </div>
            )}
            <ul>{rest.slice(0, paging.shown).map((paper, i) => row(paper, pinned.length + i))}</ul>
            {paging.shown < rest.length ? <div ref={paging.marker}><Spinner label="More papers" className="mt-4" /></div> : null}
          </section>
        ) : null}
        {pages.length > 0 ? (
          <section className="mt-8">
            <h2 className="mb-1 px-3 text-[12px] font-medium text-[var(--color-ink-faint)]">In the text</h2>
            <ul>
              {pages.map((hit, i) => (
                <HitRow key={`${hit.id}:${hit.page}`} hit={hit} q={q} order={i} />
              ))}
            </ul>
          </section>
        ) : null}
      </main>
    </Scroller>
  );
}

/** The first row in view and where it stands; null while the list stands at its top, where a new paper is to be seen. */
function firstRow(scroller: HTMLDivElement | null): { row: Element; top: number } | null {
  if (!scroller?.scrollTop) return null;
  const edge = scroller.getBoundingClientRect().top;
  for (const row of scroller.querySelectorAll("main li")) {
    const { top, bottom } = row.getBoundingClientRect();
    if (bottom > edge) return { row, top };
  }
  return null;
}

/** The answer for the search field: a DOI or arXiv id is looked up by identifier, anything else by words. */
function ask(q: string): Promise<Found> {
  const id = identifierIn(q);
  return id ? findIdentified(id) : api.library(q);
}

function HitRow({ hit, q, order }: { hit: PageHit; q: string; order: number }) {
  const href = readHref(hit.id, hit.page, null, q);
  return (
    <li className="pb-row-in" style={rowDelay(order)}>
      <a
        href={href}
        {...readSoon(hit.id, hit.page)}
        onClick={(event) => linkClick(event, href)}
        className="block rounded-[var(--radius-control)] px-3 py-2.5 transition-colors hover:bg-[var(--color-hover)]"
      >
        <span className="flex items-baseline gap-4">
          <span className="min-w-0 flex-1 truncate text-[14px] text-[var(--color-ink-muted)]">{hit.title}</span>
          <span className="shrink-0 text-[13px] text-[var(--color-ink-faint)]">p. {hit.page}</span>
        </span>
        <span className="mt-0.5 block font-[family-name:var(--font-read)] text-[15px] leading-relaxed text-[var(--color-ink)]">
          <Snippet text={hit.snippet} />
        </span>
      </a>
    </li>
  );
}
