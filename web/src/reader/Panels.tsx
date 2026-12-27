import clsx from "clsx";
import { ChevronDown, ChevronUp, X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import type { Note } from "../api";
import { NoteCard } from "../notes/NoteCard";
import { NoteDetail } from "../notes/NoteDetail";
import { IconButton } from "../ui/controls";

/**
 * A pane over the page; the page never moves for it. Both panes are the same sheet of glass: flush with the window's
 * edge, square corners, from under the top row to the foot. The top row is never covered. They open and close at
 * once, with no motion.
 */
export function Pane({ side, open, children }: { side: "left" | "right"; open: boolean; children: ReactNode }) {
  return (
    <aside
      aria-hidden={!open}
      className={clsx(
        "glass fixed bottom-0 top-10 z-20 flex-col rounded-none border-y-0",
        side === "left" ? "left-0 w-[min(var(--rail-w),100vw)] border-l-0" : "right-0 w-[min(calc(var(--panel-w)+12px),100vw)] border-r-0",
        open ? "flex" : "hidden",
      )}
    >
      <div className={clsx("min-h-0 flex-1 overflow-y-auto", side === "left" ? "p-2" : "p-3")}>{children}</div>
    </aside>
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

  /* A press anywhere outside the open card closes it; the page decides for itself (a press on a mark chooses that mark), and a menu or tooltip of the card's own is inside it. A press on another card changes nothing until its click opens that card: closing the open one, or taking the cursor out of its comment, would move the list under the pointer and the click would miss. */
  const close = useRef(onSelect);
  close.current = onSelect;
  useEffect(() => {
    if (!present) return;
    const away = (event: PointerEvent) => {
      const target = event.target as HTMLElement;
      if (openRef.current?.contains(target) || target.closest?.(".pdfViewer, article, [data-radix-popper-content-wrapper], [role=tooltip]")) return;
      close.current(null);
    };
    const hold = (event: MouseEvent) => {
      if ((event.target as HTMLElement).closest?.("article")) event.preventDefault();
    };
    window.addEventListener("pointerdown", away, true);
    window.addEventListener("mousedown", hold, true);
    return () => {
      window.removeEventListener("pointerdown", away, true);
      window.removeEventListener("mousedown", hold, true);
    };
  }, [present, selected]);
  if (!notes.length) {
    return <p className="px-2 py-6 text-center text-[13px] text-[var(--color-ink-faint)]">Mark an area, or select words and comment on them.</p>;
  }
  return (
    <div className="flex flex-col">
      {notes.map((note) =>
        note.id === selected ? (
          <div key={note.id} ref={openRef} className="mb-2 rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-3 shadow-[var(--card-lift)]">
            <NoteDetail note={note} onChange={onChange} onRemove={onRemove} inReader />
          </div>
        ) : (
          <NoteCard key={note.id} note={note} compact onOpen={() => onSelect(note)} />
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
