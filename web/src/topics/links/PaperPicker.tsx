import { Search } from "lucide-react";
import { useId, useMemo, useState, type KeyboardEvent, type Ref } from "react";
import type { Paper } from "../../api";
import { matching } from "./graph";

/** A field that finds a paper by the words of its title, authors or year: arrows move through what is found, Enter picks. */
export function PaperPicker({ papers, label, placeholder, onPick, onPoint, onEscape, fieldRef, autoFocus, floating }: {
  papers: Map<string, Paper>;
  label: string;
  placeholder: string;
  onPick: (paper: string) => void;
  /** The paper under the arrows, to be lit on the map. */
  onPoint?: (paper: string | null) => void;
  onEscape?: () => void;
  fieldRef?: Ref<HTMLInputElement>;
  autoFocus?: boolean;
  /** The list hangs under the field instead of making room for itself. */
  floating?: boolean;
}) {
  const [typed, setTyped] = useState("");
  const [at, setAt] = useState(0);
  const list = useId();
  const found = useMemo(() => matching(papers.values(), typed), [papers, typed]);
  const move = (to: number) => {
    setAt(to);
    onPoint?.(found[to]?.id ?? null);
    document.getElementById(`${list}-${to}`)?.scrollIntoView({ block: "nearest" });
  };
  const pick = (paper: string) => {
    setTyped("");
    onPoint?.(null);
    onPick(paper);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (found.length) move((at + (event.key === "ArrowDown" ? 1 : found.length - 1)) % found.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (found[at]) pick(found[at].id);
    } else if (event.key === "Escape") {
      event.stopPropagation();
      setTyped("");
      onPoint?.(null);
      if (onEscape) onEscape();
      else event.currentTarget.blur();
    }
  };
  return (
    <div className="relative min-w-0 flex-1">
      <div className="flex h-8 items-center gap-2 px-2.5">
        <Search size={14} strokeWidth={1.8} aria-hidden="true" className="shrink-0 text-[var(--color-ink-faint)]" />
        <input
          ref={fieldRef}
          autoFocus={autoFocus}
          value={typed}
          onChange={(event) => {
            setTyped(event.target.value);
            setAt(0);
          }}
          onKeyDown={onKeyDown}
          onBlur={() => onPoint?.(null)}
          role="combobox"
          aria-label={label}
          aria-expanded={found.length > 0}
          aria-controls={list}
          aria-activedescendant={found.length ? `${list}-${at}` : undefined}
          aria-autocomplete="list"
          placeholder={placeholder}
          spellCheck={false}
          autoComplete="off"
          className="h-full w-full min-w-0 bg-transparent text-[13px] text-[var(--color-ink)] outline-none placeholder:text-[var(--color-ink-faint)]"
        />
      </div>
      {typed.trim() ? (
        <ul id={list} role="listbox" aria-label="Papers" className={floating ? "absolute inset-x-0 top-[calc(100%+8px)] z-10 max-h-[min(320px,50vh)] overflow-y-auto rounded-[var(--radius-menu)] border border-[var(--glass-edge)] bg-[var(--color-raised)] p-1 shadow-[var(--glass-lift)]" : "max-h-[240px] overflow-y-auto"}>
          {found.map((paper, n) => (
            <li
              key={paper.id}
              id={`${list}-${n}`}
              role="option"
              aria-selected={n === at}
              onPointerMove={() => n !== at && move(n)}
              onPointerDown={(event) => event.preventDefault()}
              onClick={() => pick(paper.id)}
              className={`cursor-default truncate rounded-[var(--radius-control)] px-2.5 py-1.5 text-[13px] ${n === at ? "bg-[var(--color-hover)]" : ""}`}
            >
              {paper.title}
            </li>
          ))}
          {found.length ? null : <li className="px-2.5 py-1.5 text-[13px] text-[var(--color-ink-faint)]">No paper has these words</li>}
        </ul>
      ) : null}
    </div>
  );
}
