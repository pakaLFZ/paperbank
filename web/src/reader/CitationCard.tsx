import { AppWindow, Check, Copy } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { DESKTOP, type Reference } from "../api";
import { readHref } from "../nav";
import { citation, citedWork } from "../ui/citations";
import { IconButton } from "../ui/controls";
import { newWindow } from "../ui/desktop";

export type CardPlace = { x: number; y: number; below: boolean; room: number };
export const CARD_WIDTH = 380;

const SMALL = "size-7";

/**
 * What a citation points to, kept minimal: the words first, then one quiet row of small icon buttons. A paper in the
 * library shows its title and byline, with Copy citation and Open in new window; any other shows its citation, its DOI
 * as a link, and Copy citation.
 */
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
      className="glass fixed z-40 flex flex-col overflow-y-auto rounded-[var(--radius-card)] px-3 pb-1.5 pt-2.5 animate-[rise_160ms_var(--ease)]"
      style={{ left: place.x, top: place.y, width: CARD_WIDTH, maxHeight: place.room, transform: place.below ? undefined : "translateY(-100%)" }}
    >
      {reference.paper ? <InLibrary paper={reference.paper} /> : <Elsewhere reference={reference} />}
    </div>
  );
}

/** The foot of the card: what stands on its left, then its buttons at the right edge. */
function Foot({ children, buttons }: { children?: ReactNode; buttons: ReactNode }) {
  return (
    <div className="-mr-1.5 mt-1.5 flex items-center gap-0.5">
      <div className="min-w-0 flex-1 truncate text-[11px] text-[var(--color-ink-faint)]">{children}</div>
      {buttons}
    </div>
  );
}

function CopyButton({ text }: { text: () => Promise<string> | string }) {
  const [copied, setCopied] = useState(false);
  const copy = () =>
    void Promise.resolve(text())
      .then((words) => navigator.clipboard.writeText(words))
      .then(() => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1200);
      });
  return (
    <IconButton label={copied ? "Copied" : "Copy citation"} onClick={copy} className={SMALL}>
      {copied ? <Check size={14} strokeWidth={1.8} /> : <Copy size={14} strokeWidth={1.6} />}
    </IconButton>
  );
}

/** "Smith", "Smith and Jones" or "Smith et al.", from authors written "Given Family; Given Family". */
function byline(authors: string | null | undefined): string {
  const names = (authors ?? "").split("; ").filter(Boolean).map((name) => (name.includes(",") ? name.split(",")[0] : name.split(" ").pop() ?? name).trim());
  if (names.length > 2) return `${names[0]} et al.`;
  return names.join(" and ");
}

function InLibrary({ paper }: { paper: NonNullable<Reference["paper"]> }) {
  const open = () => {
    const href = readHref(paper.id);
    if (DESKTOP) newWindow(href);
    else window.open(href, "_blank", "noopener");
  };
  const meta = [byline(paper.authors), paper.year, paper.container].filter(Boolean).join(" · ");
  const words = () =>
    citation(paper.id).then(
      (found) => found.text ?? `${meta}. ${paper.title}.`,
      () => `${meta}. ${paper.title}.`,
    );
  return (
    <>
      <p className="text-[14px] leading-snug text-[var(--color-ink)]">{paper.title}</p>
      {meta ? <p className="mt-0.5 truncate text-[12px] text-[var(--color-ink-muted)]">{meta}</p> : null}
      <Foot
        buttons={
          <>
            <CopyButton text={words} />
            <IconButton label="Open in new window" onClick={open} className={SMALL}>
              <AppWindow size={14} strokeWidth={1.6} />
            </IconButton>
          </>
        }
      >
        In your library
      </Foot>
    </>
  );
}

function Elsewhere({ reference }: { reference: Reference }) {
  const [formatted, setFormatted] = useState<string | null>(null);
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
  return (
    <>
      <p className="select-text text-[13.5px] leading-relaxed text-[var(--color-ink)]">{text}</p>
      <Foot buttons={<CopyButton text={() => text} />}>
        {reference.doi ? (
          <a
            href={`https://doi.org/${reference.doi}`}
            target="_blank"
            rel="noreferrer"
            className="hover:text-[var(--color-ink)] hover:underline"
          >
            doi.org/{reference.doi}
          </a>
        ) : null}
      </Foot>
    </>
  );
}
