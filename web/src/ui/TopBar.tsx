import clsx from "clsx";
import { ArrowLeft, Search, X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { go, linkClick } from "../nav";
import { AddPaperButton } from "./AddPaperButton";
import { DevicePicker } from "./DevicePicker";
import { IconButton, Kbd, SettingsButton, ThemeButton } from "./controls";

/** The top row of the Library, Topics, Notes and Settings, laid out as the reader's: 40 px of matte glass the page scrolls under, its 32 px buttons 8 px from the window's edges. The places on the left; then "Add paper" in the same words (not on Settings); at the right end, together: the library's device, the theme and Settings, then (in the desktop app) the window buttons. In the desktop app it is the window's title row: empty parts drag the window. Settings shows a way back first. */
export function TopBar({ place, children }: { place: "library" | "topics" | "notes" | "settings"; children?: ReactNode }) {
  const tabs = [
    { key: "library", label: "Library", href: "/" },
    { key: "topics", label: "Topics", href: "/topics" },
    { key: "notes", label: "Notes", href: "/notes" },
  ] as const;
  return (
    <header
      data-tauri-drag-region
      className="matte sticky top-0 z-20 flex h-10 select-none items-center gap-1 pl-[calc(8px+var(--pb-caption-left,0px))] pr-[calc(8px+var(--pb-caption-right,0px))]"
    >
      {place === "settings" ? <BackButton /> : null}
      <nav data-tauri-drag-region className="flex items-center gap-0.5" aria-label="Places">
        {tabs.map((tab) => (
          <a
            key={tab.key}
            href={tab.href}
            onClick={(event) => linkClick(event, tab.href)}
            aria-current={place === tab.key ? "page" : undefined}
            className={clsx(
              "inline-flex h-8 items-center rounded-[var(--radius-control)] px-2.5 text-[13px] font-medium transition-colors",
              place === tab.key
                ? "text-[var(--color-ink)]"
                : "text-[var(--color-ink-faint)] hover:bg-[var(--color-hover)] hover:text-[var(--color-ink)]",
            )}
          >
            {tab.label}
          </a>
        ))}
        {place !== "settings" ? <AddPaperButton onLibrary={place === "library"} /> : null}
      </nav>
      <div data-tauri-drag-region className="min-w-0 flex-1 self-stretch" />
      {children}
      <DevicePicker />
      <ThemeButton />
      <SettingsButton />
    </header>
  );
}

/** Settings' way out: back to the page it was opened from (the Library when there is none); Escape does the same. */
function BackButton() {
  const leave = () => (window.history.length > 1 ? window.history.back() : go("/"));
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !(event.target as HTMLElement).closest("input, textarea, [contenteditable=true]")) leave();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  return (
    <IconButton label="Back" keys="Esc" onClick={leave}>
      <ArrowLeft size={16} strokeWidth={1.7} />
    </IconButton>
  );
}

/** The one search field of a page; "/" focuses it from anywhere. */
export function SearchField({ value, onChange, placeholder }: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (event.key === "/" && !target.closest("input, textarea, [contenteditable=true]")) {
        event.preventDefault();
        input.current?.focus();
        input.current?.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <label className="group flex h-12 items-center gap-3 rounded-[var(--radius-card)] bg-[var(--color-surface)] px-4 shadow-[var(--card-lift)] transition-shadow focus-within:shadow-[var(--glass-lift)]">
      <Search size={17} strokeWidth={1.7} className="shrink-0 text-[var(--color-ink-faint)]" />
      <input
        ref={input}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") onChange("");
        }}
        placeholder={placeholder}
        spellCheck={false}
        autoFocus
        className="h-full min-w-0 flex-1 bg-transparent text-[16px] outline-none"
      />
      {value ? (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => onChange("")}
          className="inline-flex size-7 items-center justify-center rounded-[var(--radius-control)] text-[var(--color-ink-faint)] hover:bg-[var(--color-hover)] hover:text-[var(--color-ink)]"
        >
          <X size={15} strokeWidth={1.7} />
        </button>
      ) : (
        <span className="hidden sm:inline">
          <Kbd>/</Kbd>
        </span>
      )}
    </label>
  );
}
