import { useEffect, useMemo, useState } from "react";
import { api, type PageHit, type Paper } from "../api";
import { go, linkClick, readHref } from "../nav";
import { preload } from "../reader/viewer";
import { SearchField, TopBar } from "../ui/TopBar";
import { Snippet } from "../ui/Snippet";

export function LibraryPage({ initial }: { initial: string }) {
  const [q, setQ] = useState(initial);
  const [found, setFound] = useState<{ papers: Paper[]; pages: PageHit[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    document.title = "Library";
    const timer = window.setTimeout(() => {
      go(q ? `/?q=${encodeURIComponent(q)}` : "/", true);
      api.library(q).then(setFound, (reason: Error) => setError(reason.message));
    }, q ? 140 : 0);
    return () => window.clearTimeout(timer);
  }, [q]);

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

  return (
    <div className="h-full overflow-y-auto">
      <TopBar place="library" />
      <main className="mx-auto box-content max-w-[860px] px-4 pb-24 pt-6 sm:px-6">
        <SearchField value={q} onChange={setQ} placeholder="Search titles, authors and the full text" />
        {error ? <p className="mt-8 text-[var(--color-danger)]">{error}</p> : null}
        {found && found.papers.length === 0 && pages.length === 0 ? (
          <p className="mt-10 text-center text-[var(--color-ink-faint)]">Nothing matches.</p>
        ) : null}
        {found && found.papers.length > 0 ? (
          <section className="mt-6">
            {q ? <h2 className="mb-1 px-3 text-[12px] font-medium text-[var(--color-ink-faint)]">Papers</h2> : null}
            <ul>
              {found.papers.map((paper) => (
                <PaperRow key={paper.id} paper={paper} />
              ))}
            </ul>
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
    </div>
  );
}

/* Pointing at a paper for a moment starts reading it, so the click finds it loaded. */
const POINTED_MS = 90;
let pointed: number | undefined;

function readSoon(paper: string, page: number | null) {
  return {
    onPointerEnter: () => {
      window.clearTimeout(pointed);
      pointed = window.setTimeout(() => preload(paper, page ?? 1), POINTED_MS);
    },
    onPointerLeave: () => window.clearTimeout(pointed),
    onPointerDown: () => preload(paper, page ?? 1),
  };
}

function PaperRow({ paper }: { paper: Paper }) {
  const href = readHref(paper.id, paper.read?.page ?? null);
  return (
    <li>
      <a
        href={href}
        {...readSoon(paper.id, paper.read?.page ?? null)}
        onClick={(event) => linkClick(event, href)}
        className="group flex items-baseline gap-4 rounded-[var(--radius-control)] px-3 py-2.5 transition-colors hover:bg-[var(--color-hover)]"
      >
        <span className="min-w-0 flex-1 truncate text-[15px] text-[var(--color-ink)]">{paper.title || paper.id.slice(0, 12)}</span>
        <span className="shrink-0 text-[13px] text-[var(--color-ink-faint)]">{paper.label}</span>
      </a>
    </li>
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
