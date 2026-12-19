import clsx from "clsx";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Collapsible } from "radix-ui";
import { useState, type ReactNode } from "react";
import { kept } from "./registry";

/*
 * The pieces of the Settings page (spec/app/settings.md): a group is a titled, bordered list of rows; a fold is a group
 * that opens and closes, showing its current value while closed, for what is set once and rarely looked at again.
 * Nothing moves when a fold opens or closes. Which folds are open is kept, so the page reopens as it was left.
 */

export const ROW = "flex min-h-11 w-full items-center gap-4 px-3.5 py-2 text-left";

export function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-6">
      <h2 className="mb-1.5 px-3.5 text-[12px] font-medium text-[var(--color-ink-faint)]">{title}</h2>
      <div className="divide-y divide-[var(--color-line)] overflow-hidden rounded-[var(--radius-card)] border border-[var(--color-line)]">{children}</div>
    </section>
  );
}

/** One setting: its name and, under it, a short line of what it does; its control at the right. */
export function Row({ name, about, children }: { name: string; about?: string; children: ReactNode }) {
  return (
    <div className={ROW}>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-[14px] text-[var(--color-ink)]">{name}</span>
        {about ? <span className="text-[12px] leading-snug text-[var(--color-ink-faint)]">{about}</span> : null}
      </span>
      {children}
    </div>
  );
}

export function Switch({ on, name, onChange }: { on: boolean; name: string; onChange: (on: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={name} onClick={() => onChange(!on)} className={clsx("relative h-5 w-9 shrink-0 rounded-full", on ? "bg-[var(--color-ink)]" : "bg-[var(--color-line)]")}>
      <span className={clsx("absolute top-0.5 size-4 rounded-full bg-[var(--color-canvas)] shadow", on ? "left-[18px]" : "left-0.5")} />
    </button>
  );
}

/** A row of choices, one chosen. */
export function Segments<T extends string | number>({ label, options, value, onChange, show }: { label: string; options: T[]; value: T; onChange: (value: T) => void; show: (value: T) => string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex shrink-0 rounded-[var(--radius-control)] bg-[var(--color-whisper)] p-0.5">
      {options.map((option) => (
        <button
          key={String(option)}
          type="button"
          role="radio"
          aria-checked={option === value}
          onClick={() => onChange(option)}
          className={clsx("h-7 rounded-[calc(var(--radius-control)-2px)] px-2.5 text-[12px] tabular-nums", option === value ? "bg-[var(--color-canvas)] text-[var(--color-ink)] shadow-[var(--card-lift)]" : "text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]")}
        >
          {show(option)}
        </button>
      ))}
    </div>
  );
}

function openFolds(): string[] {
  try {
    return JSON.parse(localStorage.getItem(kept.settingsOpen.key) ?? "[]") as string[];
  } catch {
    return [];
  }
}

/** A group that opens and closes; closed, its header shows `value` (the current choice). */
export function Fold({ title, value, children }: { title: string; value?: string; children: ReactNode }) {
  const [open, setOpen] = useState(() => openFolds().includes(title));
  const toggle = (next: boolean) => {
    setOpen(next);
    const others = openFolds().filter((name) => name !== title);
    localStorage.setItem(kept.settingsOpen.key, JSON.stringify(next ? [...others, title] : others));
  };
  return (
    <Collapsible.Root open={open} onOpenChange={toggle} className="mt-6 overflow-hidden rounded-[var(--radius-card)] border border-[var(--color-line)]">
      <Collapsible.Trigger className={clsx(ROW, "hover:bg-[var(--color-whisper)]")}>
        {open ? <ChevronDown size={15} strokeWidth={1.7} className="shrink-0 text-[var(--color-ink-muted)]" /> : <ChevronRight size={15} strokeWidth={1.7} className="shrink-0 text-[var(--color-ink-muted)]" />}
        <span className="flex-1 text-[14px] font-medium text-[var(--color-ink)]">{title}</span>
        {value && !open ? <span className="min-w-0 truncate text-[13px] text-[var(--color-ink-muted)]">{value}</span> : null}
      </Collapsible.Trigger>
      <Collapsible.Content className="border-t border-[var(--color-line)]">{children}</Collapsible.Content>
    </Collapsible.Root>
  );
}
