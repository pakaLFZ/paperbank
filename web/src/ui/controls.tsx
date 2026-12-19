import clsx from "clsx";
import { Moon, Settings, Sun } from "lucide-react";
import { forwardRef, useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { linkClick } from "../nav";
import { Tip } from "./Tip";
import { kept } from "../settings/registry";

type IconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string;
  keys?: string;
  active?: boolean;
  tipSide?: "top" | "bottom" | "left" | "right";
  children: ReactNode;
};

/** A borderless square button: a faint fill on hover; the chosen tool keeps a soft grey fill (ink at 10 %) and its icon in full ink, never a solid ink block. */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, keys, active, tipSide, className, children, ...rest },
  ref,
) {
  return (
    <Tip label={label} keys={keys} side={tipSide}>
      <button
        ref={ref}
        type="button"
        aria-label={label}
        aria-pressed={active}
        className={clsx(
          "inline-flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-control)] transition-colors duration-150 disabled:cursor-default disabled:opacity-35",
          active
            ? "bg-[color-mix(in_srgb,var(--color-ink)_10%,transparent)] text-[var(--color-ink)]"
            : "text-[var(--color-ink-muted)] hover:bg-[var(--color-hover)] hover:text-[var(--color-ink)]",
          className,
        )}
        {...rest}
      >
        {children}
      </button>
    </Tip>
  );
});

/** One row of a menu: its icon and its words on one line. */
export const MENU_ROW = "flex h-8 w-full items-center gap-2.5 rounded-[var(--radius-control)] px-2.5 text-left text-[13px] text-[var(--color-ink)] hover:bg-[var(--color-hover)] [&>svg]:shrink-0 [&>svg]:text-[var(--color-ink-muted)]";

export function useTheme(): [boolean, () => void] {
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === "dark");
  useEffect(() => {
    if (dark) document.documentElement.dataset.theme = "dark";
    else delete document.documentElement.dataset.theme;
  }, [dark]);
  const toggle = () => {
    setDark((was) => {
      try {
        localStorage.setItem(kept.theme.key, was ? "light" : "dark");
      } catch {
        /* a private window keeps no theme */
      }
      return !was;
    });
  };
  return [dark, toggle];
}

export function ThemeButton() {
  const [dark, toggle] = useTheme();
  return (
    <IconButton label={dark ? "Light theme" : "Dark theme"} onClick={toggle}>
      {dark ? <Sun size={16} strokeWidth={1.6} /> : <Moon size={16} strokeWidth={1.6} />}
    </IconButton>
  );
}

/** Opens the Settings page; it stands beside the theme button in the Library, Notes and the reader. */
export function SettingsButton() {
  return (
    <Tip label="Settings">
      <a
        href="/settings"
        aria-label="Settings"
        onClick={(event) => linkClick(event, "/settings")}
        className="inline-flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-control)] text-[var(--color-ink-muted)] transition-colors duration-150 hover:bg-[var(--color-hover)] hover:text-[var(--color-ink)]"
      >
        <Settings size={16} strokeWidth={1.6} />
      </a>
    </Tip>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="rounded-[var(--radius-chip)] bg-[var(--color-whisper)] px-1.5 py-px font-[family-name:var(--font-mono)] text-[11px] text-[var(--color-ink-faint)]">
      {children}
    </kbd>
  );
}
