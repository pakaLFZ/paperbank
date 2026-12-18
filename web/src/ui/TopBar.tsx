import clsx from "clsx";
import { ArrowLeft, Search, X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { go, linkClick } from "../nav";
import { DevicePicker } from "./DevicePicker";
import { IconButton, Kbd, SettingsButton, ThemeButton } from "./controls";

/** Library, Topics and Notes: the three places, one switch. At the right edge, together: the library's device, the theme and Settings, then (in the desktop app) the window buttons. In the desktop app it is also the window's title row: empty parts drag the window. Settings shows a way back first. */
export function TopBar({ place, children }: { place: "library" | "topics" | "notes" | "settings"; children?: ReactNode }) {
  const tabs = [
    { key: "library", label: "Library", href: "/" },
    { key: "topics", label: "Topics", href: "/topics" },
    { key: "notes", label: "Notes", href: "/notes" },
  ] as const;
  return (
    <header data-tauri-drag-region className="sticky top-0 z-20 flex h-14 items-center bg-[color-mix(in_srgb,var(--color-canvas)_86%,transparent)] pl-[var(--pb-caption-left,0px)] backdrop-blur-xl">
      <div data-tauri-drag-region className="h-full min-w-0 flex-1">
        <div data-tauri-drag-region className="mx-auto flex h-full max-w-[1180px] items-center gap-1.5 px-3 sm:gap-3 sm:px-6">
          {place === "settings" ? <BackButton /> : null}
          <nav data-tauri-drag-region className="flex items-center gap-1" aria-label="Places">
            {tabs.map((tab) => (
              <a
                key={tab.key}
                href={tab.href}
                onClick={(event) => linkClick(event, tab.href)}
                aria-current={place === tab.key ? "page" : undefined}
                className={clsx(
                  "rounded-[var(--radius-control)] px-2 py-1.5 text-[14px] font-medium transition-colors sm:px-3",
                  place === tab.key
                    ? "text-[var(--color-ink)]"
                    : "text-[var(--color-ink-faint)] hover:bg-[var(--color-hover)] hover:text-[var(--color-ink)]",
                )}
              >
                {tab.label}
              </a>
            ))}
          </nav>
          <div data-tauri-drag-region className="flex-1 self-stretch" />
          {children}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-0.5 pr-[calc(var(--pb-caption-right,0px)+8px)]">
        <DevicePicker />
        <ThemeButton />
        <SettingsButton />
      </div>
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
