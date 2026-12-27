import clsx from "clsx";
import { Check, ChevronDown, Hash } from "lucide-react";
import { Popover } from "radix-ui";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { api, onNoteEvent, type Note } from "../api";
import { onReturn } from "../ui/banks";
import { go } from "../nav";
import { SearchField, TopBar } from "../ui/TopBar";
import { colorName } from "./ColorDots";
import { isComment, NoteCard } from "./NoteCard";
import { NoteDetail } from "./NoteDetail";
import { Spinner } from "../ui/Spinner";
import { Scroller } from "../ui/Scroller";

type Filters = { color: string | null; tag: string | null; commented: boolean; deleted: boolean };

export function NotesPage({ initial }: { initial: string }) {
  const [q, setQ] = useState(initial);
  const [filters, setFilters] = useState<Filters>({ color: null, tag: null, commented: false, deleted: false });
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [meta, setMeta] = useState<{ tags: string[]; colors: string[] }>({ tags: [], colors: [] });
  const [open, setOpen] = useState<Note | null>(null);

  const load = useCallback(() => {
    api
      .notes({ q, color: filters.color ?? undefined, tag: filters.tag ?? undefined, commented: filters.commented, deleted: filters.deleted, limit: 400 })
      .then((found) => setNotes(found.notes.filter(isComment)));
    api.meta().then(setMeta);
  }, [q, filters]);

  useEffect(() => {
    document.title = "Notes";
    const timer = window.setTimeout(() => {
      go(q ? `/notes?q=${encodeURIComponent(q)}` : "/notes", true);
      load();
    }, q ? 140 : 0);
    return () => window.clearTimeout(timer);
  }, [q, load]);

  useEffect(() => onNoteEvent((event) => event.kind !== "library" && load()), [load]);
  useEffect(() => onReturn(load), [load]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && open && !(event.target as HTMLElement).closest(".cm-editor")) setOpen(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const changed = (note: Note) => {
    setNotes((list) => (list ?? []).map((n) => (n.id === note.id ? { ...n, ...note } : n)));
    setOpen((was) => (was && was.id === note.id ? { ...was, ...note } : was));
    if (Boolean(note.deleted) !== filters.deleted) {
      setOpen(null);
      setNotes((list) => (list ?? []).filter((n) => n.id !== note.id));
    }
  };

  const set = (changes: Partial<Filters>) => setFilters((was) => ({ ...was, ...changes }));

  return (
    <Scroller className="h-full">
      <TopBar place="notes" />
      <main className={clsx("mx-auto max-w-[1180px] px-4 pb-24 pt-6 transition-[padding] duration-300 sm:px-6", open && "lg:pr-[calc(var(--panel-w)+36px)]")}>
        <div className="mx-auto max-w-[860px]">
          <SearchField value={q} onChange={setQ} placeholder="Search quotes, comments, replies, tags and references" />
          <div className="mt-3 flex flex-wrap items-center gap-1">
            {meta.colors.map((color) => (
              <Pill key={color} on={filters.color === color} onClick={() => set({ color: filters.color === color ? null : color })} label={colorName(color)}>
                <span className="block size-3 rounded-full" style={{ background: color }} />
              </Pill>
            ))}
            {meta.tags.length ? <TagMenu tags={meta.tags} value={filters.tag} onPick={(tag) => set({ tag })} /> : null}
            <Pill on={filters.commented} onClick={() => set({ commented: !filters.commented })}>Commented</Pill>
            <div className="flex-1" />
            <Pill on={filters.deleted} onClick={() => set({ deleted: !filters.deleted })}>Deleted</Pill>
          </div>
        </div>
        <Spinner active={notes === null} label="Loading notes" className="mt-10" />
        {notes && notes.length === 0 ? (
          <p className="mt-16 text-center text-[var(--color-ink-faint)]">
            {q || filters.color || filters.tag || filters.commented ? "Nothing matches." : filters.deleted ? "Nothing deleted." : "Comments you make while reading gather here."}
          </p>
        ) : null}
        <div className="mt-8 gap-4 [column-fill:balance] sm:columns-2 xl:columns-3">
          {(notes ?? []).map((note) => (
            <NoteCard key={note.id} note={note} selected={open?.id === note.id} onOpen={() => setOpen(note)} />
          ))}
        </div>
      </main>
      <aside
        aria-label="Note"
        className={clsx(
          "glass fixed bottom-3 right-3 top-[52px] z-30 w-[min(var(--panel-w),calc(100vw-24px))] overflow-y-auto rounded-[var(--radius-pane)] p-4 transition-[transform,opacity] duration-300 [transition-timing-function:var(--ease)]",
          open ? "translate-x-0 opacity-100" : "pointer-events-none translate-x-6 opacity-0",
        )}
      >
        {open ? <NoteDetail key={open.id} note={open} onChange={changed} onClose={() => setOpen(null)} /> : null}
      </aside>
    </Scroller>
  );
}

function Pill({ on, onClick, label, children }: { on: boolean; onClick: () => void; label?: string; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={label}
      onClick={onClick}
      className={clsx(
        "inline-flex h-8 items-center gap-1.5 rounded-[var(--radius-control)] px-2.5 text-[13px] transition-colors",
        on ? "bg-[var(--color-ink)] text-[var(--color-on-ink)]" : "text-[var(--color-ink-muted)] hover:bg-[var(--color-hover)] hover:text-[var(--color-ink)]",
      )}
    >
      {children}
    </button>
  );
}

function TagMenu({ tags, value, onPick }: { tags: string[]; value: string | null; onPick: (tag: string | null) => void }) {
  const [open, setOpen] = useState(false);
  const pick = (tag: string | null) => {
    onPick(tag);
    setOpen(false);
  };
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          className={clsx(
            "inline-flex h-8 items-center gap-1 rounded-[var(--radius-control)] px-2.5 text-[13px] transition-colors",
            value ? "bg-[var(--color-ink)] text-[var(--color-on-ink)]" : "text-[var(--color-ink-muted)] hover:bg-[var(--color-hover)] hover:text-[var(--color-ink)]",
          )}
        >
          <Hash size={13} strokeWidth={1.8} />
          {value ?? "Tag"}
          <ChevronDown size={13} strokeWidth={1.8} className="opacity-60" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="start" sideOffset={6} className="glass z-50 max-h-[50vh] min-w-[180px] overflow-y-auto rounded-[var(--radius-menu)] p-1">
          <MenuRow on={value === null} onClick={() => pick(null)}>Every tag</MenuRow>
          {tags.map((tag) => (
            <MenuRow key={tag} on={value === tag} onClick={() => pick(tag)}>
              #{tag}
            </MenuRow>
          ))}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function MenuRow({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex h-8 w-full items-center gap-2 rounded-[var(--radius-control)] px-2 text-left text-[13px] hover:bg-[var(--color-hover)]"
    >
      <span className="w-4">{on ? <Check size={13} strokeWidth={2} /> : null}</span>
      {children}
    </button>
  );
}
