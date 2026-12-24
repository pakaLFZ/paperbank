import clsx from "clsx";
import { useEffect, useState } from "react";

/*
 * The app's one notification channel: toast("...") from anywhere shows a short message at the bottom centre;
 * <Toaster /> (mounted once in App) draws them. A message stays SHOWN_MS, or until clicked; one that offers an action
 * (Undo) stays longer.
 */

type Action = { label: string; run: () => void };
type Toast = { id: number; text: string; tone: "plain" | "danger"; action?: Action };

const SHOWN_MS = 4200;
const ACTION_SHOWN_MS = 9000;
let next = 0;
let shown: Toast[] = [];
const listeners = new Set<(toasts: Toast[]) => void>();

function publish(toasts: Toast[]): void {
  shown = toasts;
  for (const listener of listeners) listener(shown);
}

export function dismiss(id: number): void {
  publish(shown.filter((each) => each.id !== id));
}

export function toast(text: string, tone: Toast["tone"] = "plain", action?: Action): number {
  const id = ++next;
  publish([...shown, { id, text, tone, action }].slice(-4));
  window.setTimeout(() => dismiss(id), action ? ACTION_SHOWN_MS : SHOWN_MS);
  return id;
}

export function Toaster() {
  const [toasts, setToasts] = useState<Toast[]>(shown);
  useEffect(() => {
    listeners.add(setToasts);
    return () => {
      listeners.delete(setToasts);
    };
  }, []);
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-6 z-[60] flex flex-col items-center gap-2 px-4" role="status" aria-live="polite">
      {toasts.map((each) => each.action ? (
        <div key={each.id} className="glass pointer-events-auto flex max-w-[min(520px,100%)] items-center gap-2 rounded-[var(--radius-menu)] py-1.5 pl-4 pr-1.5 text-[13.5px] text-[var(--color-ink)] animate-[rise_160ms_var(--ease)]">
          <span className="min-w-0">{each.text}</span>
          <button
            type="button"
            onClick={() => {
              dismiss(each.id);
              each.action?.run();
            }}
            className="h-7 shrink-0 rounded-[var(--radius-control)] px-2.5 font-medium hover:bg-[var(--color-hover)]"
          >
            {each.action.label}
          </button>
        </div>
      ) : (
        <button
          key={each.id}
          type="button"
          onClick={() => dismiss(each.id)}
          className={clsx(
            "glass pointer-events-auto max-w-[min(520px,100%)] rounded-[var(--radius-menu)] px-4 py-2.5 text-left text-[13.5px] animate-[rise_160ms_var(--ease)]",
            each.tone === "danger" ? "text-[var(--color-danger)]" : "text-[var(--color-ink)]",
          )}
        >
          {each.text}
        </button>
      ))}
    </div>
  );
}
