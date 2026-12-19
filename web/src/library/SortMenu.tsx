import { ArrowDownUp, Check } from "lucide-react";
import { Popover } from "radix-ui";
import { useState } from "react";
import type { Paper } from "../api";
import { MENU_ROW } from "../ui/controls";
import { kept } from "../settings/registry";

export type SortBy = "read" | "added" | "name";
export type Sort = { by: SortBy; reverse: boolean };

const KEPT = kept.librarySort.key;
const NAMES: Record<SortBy, string> = { read: "Last read", added: "Date added", name: "Name" };
const ORDERS: Record<SortBy, [string, string]> = { read: ["Newest first", "Oldest first"], added: ["Newest first", "Oldest first"], name: ["A to Z", "Z to A"] };

function keptSort(): Sort {
  try {
    const kept = JSON.parse(localStorage.getItem(KEPT) ?? "null") as Sort | null;
    if (kept && kept.by in NAMES) return { by: kept.by, reverse: Boolean(kept.reverse) };
  } catch {
    /* nothing kept */
  }
  return { by: "read", reverse: false };
}

/** The Library's order, kept in this browser or app like the theme: how this screen reads, not library data. */
export function useSort(): [Sort, (sort: Sort) => void] {
  const [sort, setSort] = useState(keptSort);
  const choose = (next: Sort) => {
    setSort(next);
    try {
      localStorage.setItem(KEPT, JSON.stringify(next));
    } catch {
      /* the order still holds until the page reloads */
    }
  };
  return [sort, choose];
}

function stamp(paper: Paper, by: SortBy): string {
  return (by === "read" ? paper.read?.at : paper.added) ?? "";
}

/** Papers in the chosen order. Dates go newest first (or oldest first when reversed); a paper with no date (never read) comes last either way, in the server's order. Names go A to Z (or Z to A). */
export function sortPapers(papers: Paper[], sort: Sort): Paper[] {
  const sorted = [...papers];
  if (sort.by === "name") {
    const collator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });
    sorted.sort((a, b) => collator.compare(a.title ?? "", b.title ?? "") * (sort.reverse ? -1 : 1));
    return sorted;
  }
  sorted.sort((a, b) => {
    const first = stamp(a, sort.by);
    const second = stamp(b, sort.by);
    if (!first || !second) return first ? -1 : second ? 1 : 0;
    const later = Date.parse(second) - Date.parse(first);
    return sort.reverse ? -later : later;
  });
  return sorted;
}

/** The icon button beside the Papers heading and its menu: what to sort by, then which way, the chosen ones ticked. */
export function SortMenu({ sort, onChange }: { sort: Sort; onChange: (sort: Sort) => void }) {
  const row = (label: string, chosen: boolean, next: Sort) => (
    <Popover.Close asChild key={label}>
      <button type="button" className={MENU_ROW} onClick={() => onChange(next)}>
        <span className="flex-1">{label}</span>
        {chosen ? <Check size={15} strokeWidth={1.7} /> : null}
      </button>
    </Popover.Close>
  );
  const bys: SortBy[] = ["read", "added", "name"];
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button
          type="button"
          aria-label={`Sort papers: ${NAMES[sort.by]}, ${ORDERS[sort.by][sort.reverse ? 1 : 0]}`}
          className="inline-flex size-7 items-center justify-center rounded-[var(--radius-control)] text-[var(--color-ink-faint)] transition-colors hover:bg-[var(--color-hover)] hover:text-[var(--color-ink)]"
        >
          <ArrowDownUp size={14} strokeWidth={1.6} />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={6} className="glass z-50 flex min-w-[200px] flex-col rounded-[var(--radius-menu)] p-1">
          {bys.map((by) => row(NAMES[by], sort.by === by, { by, reverse: sort.by === by ? sort.reverse : false }))}
          <div aria-hidden className="mx-2 my-1 h-px bg-[var(--color-line)]" />
          {row(ORDERS[sort.by][0], !sort.reverse, { by: sort.by, reverse: false })}
          {row(ORDERS[sort.by][1], sort.reverse, { by: sort.by, reverse: true })}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
