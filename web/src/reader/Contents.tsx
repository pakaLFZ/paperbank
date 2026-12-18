import clsx from "clsx";
import { ChevronRight } from "lucide-react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { useEffect, useState } from "react";
import { Spinner } from "../ui/Spinner";
import { structureOf, type Entry } from "./structure";

/**
 * The contents pane: the paper's structure as a tree (structure.ts). The paper's title is the first row and stands
 * open, showing the sections; a row with parts under it has an arrow that opens and closes them; pressing a row's
 * words goes there; its page number stands at its right. Read when the pane is first opened.
 */
export function Contents({ pdf, open, title, onGo, onPlace }: {
  pdf: PDFDocumentProxy | null;
  open: boolean;
  title: string;
  /** Go to a destination of the PDF's own outline. */
  onGo: (dest: string | unknown[]) => void;
  /** Go to a page, and to a height on it when one is known. */
  onPlace: (page: number, top: number | null) => void;
}) {
  const [tree, setTree] = useState<Entry[] | null>(null);
  useEffect(() => {
    if (!pdf || !open || tree) return;
    let alive = true;
    structureOf(pdf).then(
      (made) => alive && setTree(made),
      () => alive && setTree([]),
    );
    return () => {
      alive = false;
    };
  }, [pdf, open, tree]);

  const pick = (entry: Entry) => {
    if (entry.dest) onGo(entry.dest);
    else if (entry.page) onPlace(entry.page, entry.top);
  };
  /* An outline whose one top row is the paper itself (often the title) is shown from the row below it. */
  const items = tree && tree.length === 1 && tree[0].items.length ? tree[0].items : (tree ?? []);
  const paper: Entry = { title: title || "This paper", dest: null, page: 1, top: null, items };

  return (
    <nav aria-label="Contents">
      <ul>
        <Row entry={paper} depth={0} startOpen onPick={pick} />
      </ul>
      <Spinner active={open && tree === null} label="Reading the structure" className="mt-4" />
      {tree && !tree.length ? <p className="px-2 py-4 text-[13px] text-[var(--color-ink-faint)]">No sections were found in this PDF.</p> : null}
    </nav>
  );
}

function Row({ entry, depth, startOpen, onPick }: { entry: Entry; depth: number; startOpen?: boolean; onPick: (entry: Entry) => void }) {
  const [open, setOpen] = useState(Boolean(startOpen));
  const parts = entry.items.length > 0;
  return (
    <li>
      <div className="flex items-start rounded-[var(--radius-control)] text-[var(--color-ink-muted)] hover:bg-[var(--color-hover)] hover:text-[var(--color-ink)]" style={{ paddingLeft: depth * 12 }}>
        {parts ? (
          <button type="button" aria-label={open ? "Close" : "Open"} aria-expanded={open} onClick={() => setOpen(!open)} className="flex h-7 w-6 shrink-0 items-center justify-center text-[var(--color-ink-faint)] hover:text-[var(--color-ink)]">
            <ChevronRight size={14} strokeWidth={1.8} className={clsx("transition-transform duration-200 [transition-timing-function:var(--ease)]", open && "rotate-90")} />
          </button>
        ) : (
          <span className="h-7 w-6 shrink-0" aria-hidden />
        )}
        <button type="button" onClick={() => onPick(entry)} className={clsx("flex min-w-0 flex-1 items-baseline gap-3 py-1.5 pr-2 text-left text-[13px] leading-snug", depth === 0 && "font-medium text-[var(--color-ink)]")}>
          <span className="min-w-0 flex-1">{entry.title}</span>
          {entry.page ? <span className="shrink-0 text-[12px] font-normal tabular-nums text-[var(--color-ink-faint)]">{entry.page}</span> : null}
        </button>
      </div>
      {parts ? (
        /* The parts slide open and shut: the row's height runs between nothing and its own (a grid row of 0fr to 1fr). */
        <div
          className={clsx("grid transition-[grid-template-rows,opacity] duration-200 [transition-timing-function:var(--ease)]", open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0")}
          inert={!open}
        >
          <ul className="min-h-0 overflow-hidden">
            {entry.items.map((child, k) => (
              <Row key={k} entry={child} depth={depth + 1} onPick={onPick} />
            ))}
          </ul>
        </div>
      ) : null}
    </li>
  );
}
