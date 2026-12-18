import clsx from "clsx";
import { Check, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { IconButton } from "./controls";

/**
 * A delete button that asks in place. Pressed, it becomes a bordered pair: a check (delete) grows out to its left, and
 * the bin turns into a cross (keep). A press anywhere else, or Escape, keeps the thing too. `hidden` keeps the bin out
 * of sight until the pointer is over its group (a `group` parent) or it has focus; the pair always shows.
 */
export function ConfirmDelete({ label = "Delete", onDelete, hidden, className }: { label?: string; onDelete: () => void; hidden?: boolean; className?: string }) {
  const [armed, setArmed] = useState(false);
  const pair = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!armed) return;
    const away = (event: PointerEvent) => {
      if (!pair.current?.contains(event.target as Node)) setArmed(false);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      setArmed(false);
    };
    window.addEventListener("pointerdown", away, true);
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("pointerdown", away, true);
      window.removeEventListener("keydown", key, true);
    };
  }, [armed]);

  if (!armed) {
    return (
      <IconButton label={label} onClick={() => setArmed(true)} className={clsx(hidden && "opacity-0 focus-visible:opacity-100 group-hover:opacity-100", className)}>
        <Trash2 size={15} strokeWidth={1.6} />
      </IconButton>
    );
  }
  return (
    <div ref={pair} role="group" aria-label={`${label}?`} className="inline-flex shrink-0 items-center rounded-[var(--radius-control)] border border-[var(--color-line)]">
      <span className="pb-grow-left inline-flex overflow-hidden">
        <IconButton
          label={`Yes, ${label.toLowerCase()}`}
          autoFocus
          onClick={() => {
            setArmed(false);
            onDelete();
          }}
          className={clsx("text-[var(--color-danger)] hover:text-[var(--color-danger)]", className)}
        >
          <Check size={15} strokeWidth={1.9} />
        </IconButton>
      </span>
      <IconButton label="Keep" onClick={() => setArmed(false)} className={className}>
        <X size={15} strokeWidth={1.7} />
      </IconButton>
    </div>
  );
}
