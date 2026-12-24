import clsx from "clsx";
import { Pencil, Pin, PinOff, Trash2 } from "lucide-react";
import { Popover } from "radix-ui";
import { useLayoutEffect, useRef, useState } from "react";
import { api, type Paper } from "../api";
import { linkClick, readHref } from "../nav";
import { keepTitles } from "../reader/paperTitles";
import { preload } from "../reader/viewer";
import { CiteButton } from "../ui/CiteButton";
import { IconButton } from "../ui/controls";
import { CopyButton } from "./CopyButton";
import { FileButton } from "./FileButton";

/* Rows fade in one after another from the top as a list appears: each waits a little longer than the one above, the
   count starting again every 50 rows (each page of the Library's auto paging), so a long list never waits long. */
const STEP_MS = 22;
const STEPS = 18;

export function rowDelay(order: number): React.CSSProperties {
  return { animationDelay: `${Math.min(order % 50, STEPS) * STEP_MS}ms` };
}

/* Pointing at a paper for a moment starts reading it, so the click finds it loaded. */
const POINTED_MS = 90;
let pointed: number | undefined;

export function readSoon(paper: string, page: number | null) {
  return {
    onPointerEnter: () => {
      window.clearTimeout(pointed);
      pointed = window.setTimeout(() => preload(paper, page ?? 1), POINTED_MS);
    },
    onPointerLeave: () => window.clearTimeout(pointed),
    onPointerDown: () => preload(paper, page ?? 1),
  };
}

/** A paper in the library; pointed at, it offers delete, pin, file in a folder, rename, cite and (in the desktop app) copy to the other bank at its right end. */
export function PaperRow({ paper, order = 0, appear = true, onRenamed, onRemoved, onPinned }: {
  paper: Paper;
  order?: number;
  /** false: the row stands at once, without fading in (a Topics folder's papers). */
  appear?: boolean;
  onRenamed: (paper: Paper) => void;
  onRemoved: () => void;
  onPinned: (paper: Paper) => void;
}) {
  const [renaming, setRenaming] = useState(false);
  const [held, setHeld] = useState(false);
  const href = readHref(paper.id, paper.read?.page ?? null);

  if (renaming) {
    return (
      <li>
        <RenameField
          paper={paper}
          onDone={(renamed) => {
            setRenaming(false);
            if (renamed) onRenamed(renamed);
          }}
        />
      </li>
    );
  }

  return (
    <li className={clsx("group relative", appear && "pb-row-in")} style={appear ? rowDelay(order) : undefined}>
      <a
        href={href}
        {...readSoon(paper.id, paper.read?.page ?? null)}
        onClick={(event) => {
          keepTitles([paper]);
          linkClick(event, href);
        }}
        className={clsx(
          "flex items-baseline gap-4 rounded-[var(--radius-control)] px-3 py-2.5 transition-colors group-hover:bg-[var(--color-hover)]",
          held && "bg-[var(--color-hover)]",
        )}
      >
        <span className="min-w-0 flex-1 truncate text-[15px] text-[var(--color-ink)]">{paper.title || paper.id.slice(0, 12)}</span>
        <span
          className={clsx(
            "shrink-0 text-[13px] text-[var(--color-ink-faint)]",
            held
              ? "invisible min-w-[206px]"
              : "group-focus-within:invisible group-focus-within:min-w-[206px] group-hover:invisible group-hover:min-w-[206px]",
          )}
        >
          {paper.label}
        </span>
      </a>
      <div
        className={clsx(
          "absolute inset-y-0 right-1.5 items-center gap-0.5",
          held ? "flex" : "hidden group-focus-within:flex group-hover:flex",
        )}
      >
        <DeleteButton paper={paper} onOpenChange={setHeld} onRemoved={onRemoved} />
        <PinButton paper={paper} onPinned={onPinned} />
        {paper.kind === "supporting-information" ? null : <FileButton paper={paper.id} onOpenChange={setHeld} />}
        <IconButton label="Rename" onClick={() => setRenaming(true)}>
          <Pencil size={15} strokeWidth={1.6} />
        </IconButton>
        <CiteButton paper={paper.id} onOpenChange={setHeld} />
        <CopyButton paper={paper} />
      </div>
    </li>
  );
}

/** Pins at once and takes the pin back if the server refuses. */
function PinButton({ paper, onPinned }: { paper: Paper; onPinned: (paper: Paper) => void }) {
  const pinned = Boolean(paper.pinned);
  const toggle = () => {
    onPinned({ ...paper, pinned: pinned ? null : new Date().toISOString() });
    api.pin(paper.id, !pinned).then(
      (saved) => onPinned({ ...paper, pinned: saved.pinned ?? null }),
      () => onPinned(paper),
    );
  };
  return (
    <IconButton label={pinned ? "Unpin" : "Pin"} onClick={toggle}>
      {pinned ? <PinOff size={15} strokeWidth={1.6} /> : <Pin size={15} strokeWidth={1.6} />}
    </IconButton>
  );
}

/** The row turned into its full title, wrapped onto as many lines as it needs: Enter or leaving it saves, Escape keeps the old title, an empty title brings back the registry's. */
function RenameField({ paper, onDone }: { paper: Paper; onDone: (renamed: Paper | null) => void }) {
  const [value, setValue] = useState(paper.title);
  const field = useRef<HTMLTextAreaElement>(null);
  const finished = useRef(false);

  useLayoutEffect(() => {
    const element = field.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${element.scrollHeight}px`;
  }, [value]);

  useLayoutEffect(() => {
    field.current?.focus();
    field.current?.select();
  }, []);

  const finish = (save: boolean) => {
    if (finished.current) return;
    finished.current = true;
    const title = value.replace(/\s+/g, " ").trim();
    if (!save || title === paper.title) return onDone(null);
    api.rename(paper.id, title).then(onDone, () => onDone(null));
  };

  return (
    <textarea
      ref={field}
      value={value}
      rows={1}
      aria-label="Title"
      spellCheck={false}
      onChange={(event) => setValue(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          finish(true);
        } else if (event.key === "Escape") {
          event.preventDefault();
          finish(false);
        }
      }}
      onBlur={() => finish(true)}
      className="block w-full resize-none overflow-hidden rounded-[var(--radius-control)] bg-[var(--color-surface)] px-3 py-2.5 text-[15px] leading-snug text-[var(--color-ink)] shadow-[var(--card-lift)] outline-none"
    />
  );
}

function DeleteButton({ paper, onOpenChange, onRemoved }: {
  paper: Paper;
  onOpenChange: (open: boolean) => void;
  onRemoved: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [withNotes, setWithNotes] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const toggle = (next: boolean) => {
    setOpen(next);
    onOpenChange(next);
    if (next) setError(null);
  };

  const remove = () => {
    setBusy(true);
    api.removePaper(paper.id, withNotes).then(
      () => {
        toggle(false);
        onRemoved();
      },
      (reason: Error) => {
        setBusy(false);
        setError(reason.message);
      },
    );
  };

  return (
    <Popover.Root open={open} onOpenChange={toggle}>
      <Popover.Trigger asChild>
        <IconButton label="Delete">
          <Trash2 size={15} strokeWidth={1.6} />
        </IconButton>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={6} className="glass z-50 flex w-[280px] flex-col gap-3 rounded-[var(--radius-menu)] p-3">
          <p className="text-[14px] font-medium text-[var(--color-ink)]">Delete this paper?</p>
          {paper.noted ? (
            <label className="flex items-center gap-2 text-[13px] text-[var(--color-ink-muted)]">
              <input
                type="checkbox"
                checked={withNotes}
                onChange={(event) => setWithNotes(event.target.checked)}
                className="size-4 accent-[var(--color-danger)]"
              />
              Also delete its notes
            </label>
          ) : null}
          {error ? <p className="text-[13px] text-[var(--color-danger)]">{error}</p> : null}
          <div className="flex justify-end gap-1">
            <Popover.Close asChild>
              <button type="button" className="h-8 rounded-[var(--radius-control)] px-3 text-[13px] hover:bg-[var(--color-hover)]">
                Cancel
              </button>
            </Popover.Close>
            <button
              type="button"
              disabled={busy}
              onClick={remove}
              className="h-8 rounded-[var(--radius-control)] bg-[var(--color-danger)] px-3 text-[13px] font-medium text-[var(--color-canvas)] disabled:opacity-50"
            >
              Delete
            </button>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
