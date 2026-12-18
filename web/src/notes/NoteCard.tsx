import clsx from "clsx";
import { MessageCircle } from "lucide-react";
import { useMemo } from "react";
import { server, type Note } from "../api";
import { go } from "../nav";
import { renderMarkdown } from "./markdown";
import { outbox } from "./outbox";

/** What the notes lists hold: an area, a pinned comment, or marked words that carry a comment. A plain highlight, underline, pen stroke or word written on the page stays a mark on the page only. */
export function isComment(note: Note): boolean {
  if (note.kind === "region" || note.kind === "note") return true;
  if (note.kind === "highlight" || note.kind === "underline") return Boolean(note.body.trim() || note.replies);
  return false;
}

export function reference(note: Note): string {
  return `${note.source?.label ?? "Unknown"}, p. ${note.page}`;
}

/** What the reader marked: the words under their marker, or the picture of the area they framed. */
export function Quote({ note, clamp, compact }: { note: Note; clamp?: boolean; compact?: boolean }) {
  if ((note.kind === "highlight" || note.kind === "underline") && note.quote) {
    return (
      <p
        className={clsx(
          "font-[family-name:var(--font-read)] text-[var(--color-ink)]",
          compact ? "text-[14px] leading-[1.5]" : "text-[15.5px] leading-[1.6]",
          clamp && (compact ? "line-clamp-4" : "line-clamp-6"),
        )}
      >
        {note.kind === "highlight" ? (
          <span className="marker" style={{ ["--mark" as string]: note.color }}>
            {note.quote}
          </span>
        ) : (
          <span
            className="underline decoration-2 underline-offset-[5px]"
            style={{ textDecorationColor: note.color, textDecorationSkipInk: "none" }}
          >
            {note.quote}
          </span>
        )}
      </p>
    );
  }
  if (note.shot) {
    return (
      <img
        src={outbox.localShot(note.id) ?? server(`/shot/${note.id}.png?v=${encodeURIComponent(note.updated)}`)}
        alt={note.quote || `Marked area on page ${note.page}`}
        loading="lazy"
        draggable={false}
        className="w-full rounded-[var(--radius-control)] bg-white"
        style={{ boxShadow: `0 0 0 1.5px ${note.color}` }}
      />
    );
  }
  return null;
}

export function Body({ text, clamp, compact }: { text: string; clamp?: boolean; compact?: boolean }) {
  const html = useMemo(() => renderMarkdown(text), [text]);
  if (!text.trim()) return null;
  return (
    <div
      className={clsx("prose-note text-[var(--color-ink)]", compact && "text-[13.5px]", clamp && "max-h-[16em] overflow-hidden [mask-image:linear-gradient(to_bottom,black_80%,transparent)]")}
      dangerouslySetInnerHTML={{ __html: html }}
      onClick={(event) => {
        const link = (event.target as HTMLElement).closest<HTMLAnchorElement>("a.mention");
        if (!link) return;
        event.preventDefault();
        event.stopPropagation();
        go(link.getAttribute("href")!);
      }}
    />
  );
}

/** A note as a card: the quote, the comment, and the reference it came from. `compact` (the reader's notes pane) sets it as tightly as the top row. Every card has a hairline edge, so it stands clear of glass. */
export function NoteCard({ note, selected, compact, onOpen }: { note: Note; selected?: boolean; compact?: boolean; onOpen: () => void }) {
  return (
    <article
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      onClick={onOpen}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onOpen();
        }
      }}
      className={clsx(
        "group flex cursor-pointer break-inside-avoid flex-col rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] shadow-[var(--card-lift)] outline-none transition-[box-shadow,transform] duration-200 [transition-timing-function:var(--ease)] hover:-translate-y-px hover:shadow-[var(--glass-lift)] focus-visible:shadow-[0_0_0_2px_var(--color-ink)]",
        compact ? "mb-2 gap-2 p-3" : "mb-4 gap-3 p-4",
        selected && "shadow-[0_0_0_1.5px_var(--color-ink),var(--glass-lift)]",
      )}
    >
      <Quote note={note} clamp compact={compact} />
      {note.kind === "text" ? (
        <p className="text-[14px]" style={{ color: note.color }}>
          {note.body}
        </p>
      ) : (
        <Body text={note.body} clamp compact={compact} />
      )}
      {note.tags.length ? (
        <div className="flex flex-wrap gap-1.5">
          {note.tags.map((tag) => (
            <span key={tag} className="text-[12.5px] text-[var(--color-ink-faint)]">
              #{tag}
            </span>
          ))}
        </div>
      ) : null}
      <footer className={clsx("flex items-center gap-2 text-[var(--color-ink-faint)]", compact ? "text-[12px]" : "text-[12.5px]")}>
        <span className="min-w-0 flex-1 truncate">{reference(note)}</span>
        {note.replies ? <MessageCircle size={13} strokeWidth={1.8} aria-label="Has replies" /> : null}
      </footer>
    </article>
  );
}
