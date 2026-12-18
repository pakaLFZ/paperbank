/** A small ring that turns while the page waits for the server; `label` is read by screen readers and shown beside it. */
export function Spinner({ label = "Loading", className = "" }: { label?: string; className?: string }) {
  return (
    <div role="status" aria-live="polite" className={`flex items-center justify-center gap-2 text-[13px] text-[var(--color-ink-faint)] ${className}`}>
      <span aria-hidden className="block size-4 animate-spin rounded-full border-[1.5px] border-[var(--color-line)] border-t-[var(--color-ink-muted)]" />
      <span>{label}</span>
    </div>
  );
}
