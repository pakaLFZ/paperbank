import { Eye } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api, onNoteEvent, type Invitation } from "../api";
import { go, parse, readHref } from "../nav";
import { lookAt } from "../reader/attention";

/**
 * An agent's invitation to look at a page or a sentence (`paperbank invite`), shown on every page of the app as a notification in the top right corner: who invites, why, and where (the paper, the page and the words). Show me opens the paper if it is not open, scrolls to the words and lights them up as a selection would; Not now (or Escape) declines. The answer shows at once and reaches the server in the background. Several waiting invitations come one at a time, oldest first, with a count.
 */
export function Invitations() {
  const [waiting, setWaiting] = useState<Invitation[]>([]);
  const answered = useRef(new Set<string>());

  useEffect(() => {
    const load = () =>
      api.invitations().then(
        (found) => {
          const left: Invitation[] = [];
          for (const each of found.invitations) if (!answered.current.has(each.id)) left.push(each);
          setWaiting(left);
        },
        () => undefined,
      );
    load();
    return onNoteEvent((event) => {
      if (event.kind === "invite" || event.kind === "answer") load();
    });
  }, []);

  const current = waiting[0] ?? null;

  const reply = (invitation: Invitation, choice: "followed" | "declined") => {
    answered.current.add(invitation.id);
    setWaiting((list) => list.filter((each) => each.id !== invitation.id));
    void api.answer(invitation.id, choice).catch(() => undefined);
    if (choice !== "followed") return;
    lookAt({ paper: invitation.paper, page: invitation.page, rects: invitation.rects, at: Date.now() });
    const route = parse(window.location);
    if (route.page !== "read" || route.paper !== invitation.paper) go(readHref(invitation.paper, invitation.page));
  };

  useEffect(() => {
    if (!current) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || (event.target as HTMLElement | null)?.closest?.("input, textarea, [contenteditable=true], .cm-editor")) return;
      event.preventDefault();
      event.stopPropagation();
      reply(current, "declined");
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  if (!current) return null;
  const where = [current.source?.label ?? "this paper", `page ${current.page}`].join(", ");
  return (
    <div
      key={current.id}
      role="alertdialog"
      aria-label={`${current.author} invites you to look at ${where}`}
      className="glass fixed right-3 top-12 z-[55] flex w-[min(360px,calc(100vw-24px))] flex-col gap-2 rounded-[var(--radius-menu)] p-3 text-[13px] animate-[rise_160ms_var(--ease)]"
    >
      <div className="flex items-center gap-2">
        <Eye size={15} strokeWidth={1.7} className="shrink-0 text-[var(--color-ink-muted)]" />
        <span className="font-medium text-[var(--color-ink)]">{current.author}</span>
        <span className="min-w-0 truncate text-[var(--color-ink-faint)]">{where}</span>
        {waiting.length > 1 ? <span className="ml-auto shrink-0 tabular-nums text-[var(--color-ink-faint)]">1 of {waiting.length}</span> : null}
      </div>
      {current.text ? <p className="whitespace-pre-wrap leading-[1.45] text-[var(--color-ink)]">{current.text}</p> : null}
      {current.quote ? <p className="line-clamp-3 border-l-2 border-[var(--color-line)] pl-2 leading-[1.45] text-[var(--color-ink-muted)]">{current.quote}</p> : null}
      <div className="mt-1 flex justify-end gap-1.5">
        <button
          type="button"
          onClick={() => reply(current, "declined")}
          className="h-8 rounded-[var(--radius-control)] px-3 text-[13px] text-[var(--color-ink-muted)] hover:bg-[var(--color-hover)] hover:text-[var(--color-ink)]"
        >
          Not now
        </button>
        <button
          type="button"
          onClick={() => reply(current, "followed")}
          className="h-8 rounded-[var(--radius-control)] bg-[var(--color-ink)] px-3 text-[13px] font-medium text-[var(--color-on-ink)] hover:opacity-90"
        >
          Show me
        </button>
      </div>
    </div>
  );
}
