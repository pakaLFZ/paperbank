import clsx from "clsx";
import { Moon, Sun } from "lucide-react";
import { forwardRef, useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Tip } from "./Tip";

type IconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string;
  keys?: string;
  active?: boolean;
  tipSide?: "top" | "bottom" | "left" | "right";
  children: ReactNode;
};

/** A borderless square button: a faint fill on hover, an ink fill when it is the chosen tool. */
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
            ? "bg-[var(--color-ink)] text-[var(--color-on-ink)]"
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

export function useTheme(): [boolean, () => void] {
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === "dark");
  useEffect(() => {
    if (dark) document.documentElement.dataset.theme = "dark";
    else delete document.documentElement.dataset.theme;
  }, [dark]);
  const toggle = () => {
    setDark((was) => {
      try {
        localStorage.setItem("paperbank.theme", was ? "light" : "dark");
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

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="rounded-[var(--radius-chip)] bg-[var(--color-whisper)] px-1.5 py-px font-[family-name:var(--font-mono)] text-[11px] text-[var(--color-ink-faint)]">
      {children}
    </kbd>
  );
}
