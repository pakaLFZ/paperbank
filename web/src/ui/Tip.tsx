import { Tooltip } from "radix-ui";
import type { ReactNode } from "react";

export function Tips({ children }: { children: ReactNode }) {
  return (
    <Tooltip.Provider delayDuration={450} skipDelayDuration={200}>
      {children}
    </Tooltip.Provider>
  );
}

/** The drawn tooltip: never the browser's own `title` box. */
export function Tip({ label, keys, side = "bottom", children }: {
  label: string;
  keys?: string;
  side?: "top" | "bottom" | "left" | "right";
  children: ReactNode;
}) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content
          side={side}
          sideOffset={8}
          className="z-50 flex items-center gap-2 rounded-[var(--radius-control)] bg-[var(--color-ink)] px-2 py-1 text-[12px] text-[var(--color-on-ink)] shadow-[var(--glass-lift)] data-[state=delayed-open]:animate-[tip-in_140ms_var(--ease)]"
        >
          {label}
          {keys ? <span className="font-[family-name:var(--font-mono)] text-[11px] opacity-60">{keys}</span> : null}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
