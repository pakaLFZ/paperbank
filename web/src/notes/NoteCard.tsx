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
export function Quote({ note, clamp }: { note: Note; clamp?: boolean }) {
  if ((note.kind === "highlight" || note.kind === "underline") && note.quote) {
    return (
      <p
        className={clsx(
          "font-[family-name:var(--font-read)] text-[15.5px] leading-[1.6] text-[var(--color-ink)]",
          clamp && "line-clamp-6",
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
        src={outbox.localShot(note.id) ?? server(`/shot/${note.id}.png`)}
        alt={`Marked area on page ${note.page}`}
        loading="lazy"
        draggable={false}
        className="w-full rounded-[var(--radius-control)] bg-white"
        style={{ boxShadow: `0 0 0 1.5px ${note.color}` }}
      />
    );
  }
  return null;
}

export function Body({ text, clamp }: { text: string; clamp?: boolean }) {
  const html = useMemo(() => renderMarkdown(text), [text]);
  if (!text.trim()) return null;
  return (
    <div
      className={clsx("prose-note text-[var(--color-ink)]", clamp && "max-h-[16em] overflow-hidden [mask-image:linear-gradient(to_bottom,black_80%,transparent)]")}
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

/** A note as a card: the quote, the comment, and the reference it came from. */
export function NoteCard({ note, selected, onOpen }: { note: Note; selected?: boolean; onOpen: () => void }) {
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
        "group mb-4 flex cursor-pointer break-inside-avoid flex-col gap-3 rounded-[var(--radius-card)] bg-[var(--color-surface)] p-4 shadow-[var(--card-lift)] outline-none transition-[box-shadow,transform] duration-200 [transition-timing-function:var(--ease)] hover:-translate-y-px hover:shadow-[var(--glass-lift)] focus-visible:shadow-[0_0_0_2px_var(--color-ink)]",
        selected && "shadow-[0_0_0_1.5px_var(--color-ink),var(--glass-lift)]",
      )}
    >
      <Quote note={note} clamp />
      {note.kind === "text" ? (
        <p className="text-[14px]" style={{ color: note.color }}>
          {note.body}
        </p>
      ) : (
        <Body text={note.body} clamp />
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
      <footer className="flex items-center gap-2 text-[12.5px] text-[var(--color-ink-faint)]">
        <span className="min-w-0 flex-1 truncate">{reference(note)}</span>
        {note.replies ? <MessageCircle size={13} strokeWidth={1.8} aria-label="Has replies" /> : null}
      </footer>
    </article>
  );
}
