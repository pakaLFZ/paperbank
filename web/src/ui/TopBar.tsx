import clsx from "clsx";
import { Search, X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { linkClick } from "../nav";
import { Kbd, SettingsButton, ThemeButton } from "./controls";

/** Library, Topics and Notes: the three places, one switch; settings and the theme at the right end. */
export function TopBar({ place, children }: { place: "library" | "topics" | "notes" | "settings"; children?: ReactNode }) {
  const tabs = [
    { key: "library", label: "Library", href: "/" },
    { key: "topics", label: "Topics", href: "/topics" },
    { key: "notes", label: "Notes", href: "/notes" },
  ] as const;
  return (
    <header className="sticky top-0 z-20 bg-[color-mix(in_srgb,var(--color-canvas)_86%,transparent)] backdrop-blur-xl">
      <div className="mx-auto flex h-14 max-w-[1180px] items-center gap-3 px-4 sm:px-6">
        <nav className="flex items-center gap-1" aria-label="Places">
          {tabs.map((tab) => (
            <a
              key={tab.key}
              href={tab.href}
              onClick={(event) => linkClick(event, tab.href)}
              aria-current={place === tab.key ? "page" : undefined}
              className={clsx(
                "rounded-[var(--radius-control)] px-3 py-1.5 text-[14px] font-medium transition-colors",
                place === tab.key
                  ? "text-[var(--color-ink)]"
                  : "text-[var(--color-ink-faint)] hover:bg-[var(--color-hover)] hover:text-[var(--color-ink)]",
              )}
            >
              {tab.label}
            </a>
          ))}
        </nav>
        <div className="flex-1" />
        {children}
        <SettingsButton />
        <ThemeButton />
      </div>
    </header>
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
