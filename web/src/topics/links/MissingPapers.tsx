import { ArrowUpRight } from "lucide-react";
import { useEffect, useState } from "react";
import { api, type MissingWork } from "../../api";
import { AddPaperButton } from "../../ui/AddPaperButton";

/* A paper cites dozens of works; the first few, which the rest of the library cites too, are the ones to look at. */
const FIRST = 12;

/** Papers that are cited here and are not in the library, the most cited first: each opens at its publisher, and its PDF, once added, joins the map. Pointing at one lights the papers that cite it. `paper`: only the works that paper cites. */
export function MissingPapers({ paper, stamp, onPoint }: {
  paper: string | null;
  /** Changes when the library does. */
  stamp: unknown;
  onPoint: (citing: string[] | null) => void;
}) {
  const [works, setWorks] = useState<MissingWork[] | null>(null);
  const [shown, setShown] = useState(paper ? FIRST : 4 * FIRST);
  useEffect(() => {
    let gone = false;
    api.missingWorks(paper).then(
      (found) => gone || setWorks(found.works),
      () => gone || setWorks([]),
    );
    return () => {
      gone = true;
    };
  }, [paper, stamp]);
  if (!works?.length) return null;
  return (
    <section aria-label="Not in your library" onPointerLeave={() => onPoint(null)}>
      <div className="flex items-center justify-between pl-1">
        <h3 className="text-[12px] font-medium text-[var(--color-ink-faint)]">Not in your library</h3>
        <AddPaperButton onLibrary={false} />
      </div>
      {works.slice(0, shown).map((work) => (
        <a
          key={work.doi}
          href={`https://doi.org/${work.doi}`}
          target="_blank"
          rel="noreferrer"
          aria-label={`Open ${work.title || work.doi} at its publisher`}
          onPointerEnter={() => onPoint(work.cited_by)}
          onFocus={() => onPoint(work.cited_by)}
          onBlur={() => onPoint(null)}
          className="group mb-2 flex flex-col gap-1.5 rounded-[var(--radius-card)] border border-dashed border-[var(--color-line)] p-3 outline-none transition-colors duration-200 hover:border-solid hover:bg-[var(--color-surface)] focus-visible:shadow-[0_0_0_2px_var(--color-ink)]"
        >
          <span className="line-clamp-3 font-[family-name:var(--font-read)] text-[14px] leading-[1.45]">{work.title || [work.container, work.year].filter(Boolean).join(", ") || work.doi}</span>
          <span className="flex items-center gap-1.5 text-[12px] text-[var(--color-ink-faint)]">
            <span className="min-w-0 flex-1 truncate">{[[work.author, work.year].filter(Boolean).join(" "), work.title ? work.container : ""].filter(Boolean).join(", ") || work.doi}</span>
            <ArrowUpRight size={14} strokeWidth={1.7} aria-hidden="true" className="shrink-0 transition-colors group-hover:text-[var(--color-ink)]" />
          </span>
        </a>
      ))}
      {works.length > shown ? (
        <button type="button" onClick={() => setShown(shown + 4 * FIRST)} className="h-8 w-full rounded-[var(--radius-control)] text-[13px] text-[var(--color-ink-muted)] hover:bg-[var(--color-hover)] hover:text-[var(--color-ink)]">
          Show more
        </button>
      ) : null}
    </section>
  );
}
