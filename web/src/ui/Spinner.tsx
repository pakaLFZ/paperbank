import { useEffect, useState } from "react";

const WAIT_MS = 200;
const FADE_MS = 180;

/**
 * A small ring that turns while the page waits for the server; `label` is read by screen readers and shown beside it.
 * It waits 0.2 s before it shows, so a quick answer shows no ring at all, then fades in; when `active` ends it fades
 * out, taking no room while it does, so what arrived stands in its place at once.
 */
export function Spinner({ label = "Loading", className = "", active = true }: { label?: string; className?: string; active?: boolean }) {
  const [phase, setPhase] = useState<"off" | "in" | "out">("off");
  useEffect(() => {
    if (active) {
      const timer = window.setTimeout(() => setPhase("in"), WAIT_MS);
      return () => window.clearTimeout(timer);
    }
    setPhase((was) => (was === "in" ? "out" : "off"));
    const timer = window.setTimeout(() => setPhase("off"), FADE_MS);
    return () => window.clearTimeout(timer);
  }, [active]);
  if (phase === "off") return null;
  return (
    <div className={phase === "out" ? "h-0" : undefined}>
      <div
        role="status"
        aria-live="polite"
        className={`flex items-center justify-center gap-2 text-[13px] text-[var(--color-ink-faint)] ${phase === "in" ? "pb-fade-in" : "pb-fade-out"} ${className}`}
      >
        <span aria-hidden className="block size-4 animate-spin rounded-full border-[1.5px] border-[var(--color-line)] border-t-[var(--color-ink-muted)]" />
        <span>{label}</span>
      </div>
    </div>
  );
}
