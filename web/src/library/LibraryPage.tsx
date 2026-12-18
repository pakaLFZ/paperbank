import { useEffect, useMemo, useState } from "react";
import { api, type PageHit, type Paper } from "../api";
import { onFiled } from "./inbox";
import { PaperRow, readSoon } from "./PaperRow";
import { DropSheet, Uploads } from "./Uploads";
import { go, linkClick, readHref } from "../nav";
import { SearchField, TopBar } from "../ui/TopBar";
import { Snippet } from "../ui/Snippet";
import { Spinner } from "../ui/Spinner";
import { useAutoPage } from "../ui/useAutoPage";
import { Scroller } from "../ui/Scroller";

export function LibraryPage({ initial }: { initial: string }) {
  const [q, setQ] = useState(initial);
  const [found, setFound] = useState<{ papers: Paper[]; pages: PageHit[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    document.title = "Library";
    const timer = window.setTimeout(() => {
      go(q ? `/?q=${encodeURIComponent(q)}` : "/", true);
      setLoading(true);
      api
        .library(q)
        .then(setFound, (reason: Error) => setError(reason.message))
        .finally(() => setLoading(false));
    }, q ? 140 : 0);
    return () => window.clearTimeout(timer);
  }, [q]);

  useEffect(() => onFiled(() => api.library(q).then(setFound, () => undefined)), [q]);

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
    setFound((was) => was && { ...was, papers: was.papers.map((each) => (each.id === changed.id ? { ...each, ...changed } : each)) });
  const pinned = q ? [] : (found?.papers ?? []).filter((paper) => paper.pinned).sort((a, b) => (b.pinned ?? "").localeCompare(a.pinned ?? ""));
  const rest = (found?.papers ?? []).filter((paper) => q || !paper.pinned);
  const paging = useAutoPage(rest.length, found);
  const row = (paper: Paper) => (
    <PaperRow
      key={paper.id}
      paper={paper}
      onRenamed={(renamed) => update({ ...paper, title: renamed.title })}
      onPinned={update}
      onRemoved={() => setFound((was) => was && { papers: was.papers.filter((each) => each.id !== paper.id), pages: was.pages.filter((hit) => hit.id !== paper.id) })}
    />
  );

  return (
    <Scroller className="h-full">
      <TopBar place="library" />
      <DropSheet />
      <main className="mx-auto box-content max-w-[860px] px-4 pb-24 pt-6 sm:px-6">
        <SearchField value={q} onChange={setQ} placeholder="Search titles, authors and the full text" />
        <Uploads />
        {error ? <p className="mt-8 text-[var(--color-danger)]">{error}</p> : null}
        {loading && !error ? <Spinner label={found ? "Searching" : "Loading the library"} className="mt-6" /> : null}
        {!loading && found && found.papers.length === 0 && pages.length === 0 ? (
          <p className="mt-10 text-center text-[var(--color-ink-faint)]">Nothing matches.</p>
        ) : null}
        {pinned.length > 0 ? (
          <section className="mt-6">
            <h2 className="mb-1 px-3 text-[12px] font-medium text-[var(--color-ink-faint)]">Pinned</h2>
            <ul>{pinned.map(row)}</ul>
          </section>
        ) : null}
        {rest.length > 0 ? (
          <section className={pinned.length > 0 ? "mt-8" : "mt-6"}>
            {q || pinned.length > 0 ? <h2 className="mb-1 px-3 text-[12px] font-medium text-[var(--color-ink-faint)]">Papers</h2> : null}
            <ul>{rest.slice(0, paging.shown).map(row)}</ul>
            {paging.shown < rest.length ? <div ref={paging.marker}><Spinner label="More papers" className="mt-4" /></div> : null}
          </section>
        ) : null}
        {pages.length > 0 ? (
          <section className="mt-8">
            <h2 className="mb-1 px-3 text-[12px] font-medium text-[var(--color-ink-faint)]">In the text</h2>
            <ul>
              {pages.map((hit) => (
                <HitRow key={`${hit.id}:${hit.page}`} hit={hit} q={q} />
              ))}
            </ul>
          </section>
        ) : null}
      </main>
    </Scroller>
  );
}

function HitRow({ hit, q }: { hit: PageHit; q: string }) {
  const href = readHref(hit.id, hit.page, null, q);
  return (
    <li>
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
