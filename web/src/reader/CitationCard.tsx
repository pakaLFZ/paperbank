import { AppWindow, Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";
import { DESKTOP, type Reference } from "../api";
import { readHref } from "../nav";
import { citedWork } from "../ui/citations";
import { IconButton, MENU_ROW } from "../ui/controls";
import { newWindow } from "../ui/desktop";

export type CardPlace = { x: number; y: number; below: boolean; room: number };
export const CARD_WIDTH = 420;

/** What a citation points to: a paper in the library, opened in a new window; any other, its citation and DOI. */
export function CitationCard({ reference, place, onEnter, onLeave }: {
  reference: Reference;
  place: CardPlace;
  onEnter: () => void;
  onLeave: () => void;
}) {
  return (
    <div
      role="dialog"
      aria-label={reference.paper ? "Cited paper, in your library" : "Cited reference"}
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
      className="glass fixed z-40 flex flex-col overflow-y-auto rounded-[var(--radius-card)] p-1 animate-[rise_160ms_var(--ease)]"
      style={{ left: place.x, top: place.y, width: CARD_WIDTH, maxHeight: place.room, transform: place.below ? undefined : "translateY(-100%)" }}
    >
      {reference.paper ? <InLibrary paper={reference.paper} /> : <Elsewhere reference={reference} />}
    </div>
  );
}

function InLibrary({ paper }: { paper: NonNullable<Reference["paper"]> }) {
  const open = () => {
    const href = readHref(paper.id);
    if (DESKTOP) newWindow(href);
    else window.open(href, "_blank", "noopener");
  };
  const published = [paper.year, paper.container].filter(Boolean).join(" · ");
  return (
    <>
      <div className="flex flex-col gap-1 px-2.5 pb-2 pt-2">
        <p className="text-[12px] text-[var(--color-ink-faint)]">In your library · {paper.label}</p>
        <p className="font-[family-name:var(--font-read)] text-[15px] leading-snug text-[var(--color-ink)]">{paper.title}</p>
        {paper.authors ? <p className="line-clamp-2 text-[12px] leading-snug text-[var(--color-ink-muted)]">{paper.authors.split("; ").join(", ")}</p> : null}
        {published ? <p className="text-[12px] text-[var(--color-ink-faint)]">{published}</p> : null}
      </div>
      <button type="button" onClick={open} className={MENU_ROW}>
        <AppWindow size={15} strokeWidth={1.6} />
        Open in new window
      </button>
    </>
  );
}

function Elsewhere({ reference }: { reference: Reference }) {
  const [formatted, setFormatted] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    setFormatted(null);
    if (!reference.doi) return;
    let live = true;
    citedWork(reference.doi).then(
      (text) => live && setFormatted(text),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [reference.doi]);
  const text = formatted ?? reference.text;
  const copy = () =>
    void navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1200);
    });
  return (
    <div className="flex flex-col gap-1">
      <p className="select-text px-2.5 pt-2 font-[family-name:var(--font-read)] text-[14px] leading-relaxed text-[var(--color-ink)]">{text}</p>
      <div className="flex items-center gap-2 pl-2.5">
        {reference.doi ? (
          <a
            href={`https://doi.org/${reference.doi}`}
            target="_blank"
            rel="noreferrer"
            className="min-w-0 flex-1 truncate font-[family-name:var(--font-mono)] text-[12px] text-[var(--color-ink-muted)] underline decoration-[var(--color-line)] underline-offset-2 hover:text-[var(--color-ink)]"
          >
            https://doi.org/{reference.doi}
          </a>
        ) : (
          <span className="flex-1" />
        )}
        <IconButton label={copied ? "Copied" : "Copy citation"} onClick={copy}>
          {copied ? <Check size={15} strokeWidth={1.8} /> : <Copy size={15} strokeWidth={1.6} />}
        </IconButton>
      </div>
    </div>
  );
}
