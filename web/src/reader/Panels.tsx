import clsx from "clsx";
import { ChevronDown, ChevronUp, X } from "lucide-react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Note } from "../api";
import { NoteCard } from "../notes/NoteCard";
import { NoteDetail } from "../notes/NoteDetail";
import { IconButton } from "../ui/controls";

type OutlineItem = { title: string; dest: string | unknown[] | null; items: OutlineItem[] };

/**
 * A floating pane over the page; the page never moves for it. The right pane, as cavitas's panel does, runs the
 * full height of the window's right edge and keeps the reader's corner buttons where they stand, so opening it
 * swaps nothing and moves nothing: the buttons end up inside it, in its header slot, and the top bar stops at it.
 */
export function Pane({ side, open, children }: { side: "left" | "right"; open: boolean; children: ReactNode }) {
  return (
    <aside
      aria-hidden={!open}
      className={clsx(
        "glass fixed z-20 flex flex-col rounded-[var(--radius-pane)] transition-[transform,opacity] duration-300 [transition-timing-function:var(--ease)]",
        side === "left" ? "bottom-3 left-2 top-12 w-[min(var(--rail-w),calc(100vw-16px))]" : "inset-y-0 right-0 w-[min(calc(var(--panel-w)+12px),100vw)] rounded-none border-y-0 border-r-0",
        open ? "translate-x-0 opacity-100" : clsx("pointer-events-none opacity-0", side === "left" ? "-translate-x-4" : "translate-x-4"),
      )}
    >
      {side === "right" ? <div className="h-10 shrink-0" aria-hidden /> : null}
      <div className={clsx("min-h-0 flex-1 overflow-y-auto", side === "left" ? "p-2" : "p-3")}>{children}</div>
    </aside>
  );
}

export function Outline({ pdf, onGo, pages, current, onPage }: {
  pdf: PDFDocumentProxy | null;
  onGo: (dest: string | unknown[]) => void;
  pages: number;
  current: number;
  onPage: (page: number) => void;
}) {
  const [items, setItems] = useState<OutlineItem[] | null>(null);
  useEffect(() => {
    if (!pdf) return;
    pdf.getOutline().then((outline) => setItems((outline as OutlineItem[] | null) ?? []));
  }, [pdf]);
  if (items && items.length) {
    return <ul className="flex flex-col">{items.map((item, k) => <OutlineRow key={k} item={item} depth={0} onGo={onGo} />)}</ul>;
  }
  const numbers = Array.from({ length: pages }, (_, k) => k + 1);
  return (
    <ul className="flex flex-col">
      {numbers.map((page) => (
        <li key={page}>
          <button
            type="button"
            onClick={() => onPage(page)}
            className={clsx(
              "w-full rounded-[var(--radius-control)] px-2.5 py-1.5 text-left text-[13px] hover:bg-[var(--color-hover)]",
              page === current ? "font-medium text-[var(--color-ink)]" : "text-[var(--color-ink-muted)]",
            )}
          >
            Page {page}
          </button>
        </li>
      ))}
    </ul>
  );
}

function OutlineRow({ item, depth, onGo }: { item: OutlineItem; depth: number; onGo: (dest: string | unknown[]) => void }) {
  return (
    <li>
      <button
        type="button"
        onClick={() => item.dest && onGo(item.dest)}
        className="w-full rounded-[var(--radius-control)] py-1.5 pr-2 text-left text-[13px] leading-snug text-[var(--color-ink-muted)] hover:bg-[var(--color-hover)] hover:text-[var(--color-ink)]"
        style={{ paddingLeft: 10 + depth * 12 }}
      >
        {item.title}
      </button>
      {item.items?.length ? (
        <ul>{item.items.map((child, k) => <OutlineRow key={k} item={child} depth={depth + 1} onGo={onGo} />)}</ul>
      ) : null}
    </li>
  );
}

/** This paper's notes in page order; the chosen one opens in place with its comment and thread. */
export function PaperNotes({ notes, selected, onSelect, onChange, onRemove }: {
  notes: Note[];
  selected: string | null;
  onSelect: (note: Note | null) => void;
  onChange: (note: Note) => void;
  onRemove: (note: Note) => void;
}) {
  const openRef = useRef<HTMLDivElement>(null);
  const present = notes.some((n) => n.id === selected);
  useEffect(() => {
    openRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [selected, present]);
  if (!notes.length) {
    return <p className="px-2 py-6 text-center text-[13px] text-[var(--color-ink-faint)]">Mark an area, or select words and comment on them.</p>;
  }
  return (
    <div className="flex flex-col">
      {notes.map((note) =>
        note.id === selected ? (
          <div key={note.id} ref={openRef} className="mb-4 rounded-[var(--radius-card)] bg-[var(--color-surface)] p-4 shadow-[var(--card-lift)]">
            <NoteDetail note={note} onChange={onChange} onRemove={onRemove} onClose={() => onSelect(null)} inReader />
          </div>
        ) : (
          <NoteCard key={note.id} note={note} onOpen={() => onSelect(note)} />
        ),
      )}
    </div>
  );
}

/** How many places the words were found and which one is shown, as pdf.js counts them; null until it has answered for these words. */
export type FindCount = { current: number; total: number } | null;

export function FindBar({ value, count, onChange, onStep, onClose }: {
  value: string;
  count: FindCount;
  onChange: (value: string) => void;
  onStep: (back: boolean) => void;
  onClose: () => void;
}) {
  const shown = !value.trim() || !count ? "" : count.total === 0 ? "No matches" : `${count.current || 1} of ${count.total}`;
  return (
    <div className="glass fixed right-2 top-12 z-30 flex h-11 w-[min(400px,calc(100vw-24px))] items-center gap-1 rounded-[var(--radius-menu)] pl-3 pr-1 animate-[rise_160ms_var(--ease)]">
      <input
        autoFocus
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") onStep(event.shiftKey);
          if (event.key === "Escape") onClose();
        }}
        placeholder="Find in this paper"
        aria-label="Find in this paper"
        className="min-w-0 flex-1 bg-transparent text-[14px] outline-none"
      />
      <span
        role="status"
        aria-live="polite"
        className={clsx("shrink-0 whitespace-nowrap pr-1 text-[12.5px] tabular-nums", count?.total === 0 ? "text-[var(--color-danger)]" : "text-[var(--color-ink-faint)]")}
      >
        {shown}
      </span>
      <IconButton label="Previous" keys="Shift Enter" onClick={() => onStep(true)}>
        <ChevronUp size={16} strokeWidth={1.7} />
      </IconButton>
      <IconButton label="Next" keys="Enter" onClick={() => onStep(false)}>
        <ChevronDown size={16} strokeWidth={1.7} />
      </IconButton>
      <IconButton label="Close" keys="Esc" onClick={onClose}>
        <X size={16} strokeWidth={1.7} />
      </IconButton>
    </div>
  );
}
