import { AppWindow, Check, ChevronLeft, ChevronRight, Copy } from "lucide-react";
import clsx from "clsx";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { DESKTOP, type Reference } from "../api";
import { readHref } from "../nav";
import { citation, citedWork } from "../ui/citations";
import { IconButton } from "../ui/controls";
import { newWindow } from "../ui/desktop";

export type CardPlace = { x: number; y: number; below: boolean; room: number };
/** A citation of several references at once ("[43–58]", "41,42,15"): every number of it, the one pointed at, and how to read each. */
export type Pages = { numbers: number[]; at: number; load: (n: number) => Promise<Reference | null> };
export const CARD_WIDTH = 380;
/** A card that turns through several references keeps this height, its words scrolling inside, so turning never shrinks it from under the pointer. */
const PAGED_HEIGHT = 200;

const SMALL = "size-7";

/**
 * What a citation points to, kept minimal: the words first, then one quiet row of small icon buttons. A paper in the
 * library shows its title and byline, with Copy citation and Open in new window; any other shows its citation, its DOI
 * as a link, and Copy citation.
 */
export function CitationCard({ reference, pages, place, onEnter, onLeave }: {
  reference: Reference;
  pages: Pages | null;
  place: CardPlace;
  onEnter: () => void;
  onLeave: () => void;
}) {
  const [at, setAt] = useState(pages?.at ?? 0);
  const [shown, setShown] = useState<Reference | null>(reference);
  const [reading, setReading] = useState(false);
  const wanted = useRef(at);
  useEffect(() => {
    wanted.current = pages?.at ?? 0;
    setAt(wanted.current);
    setShown(reference);
    setReading(false);
  }, [reference, pages]);
  const turn = (step: number) => {
    if (!pages) return;
    const next = (at + step + pages.numbers.length) % pages.numbers.length;
    wanted.current = next;
    setAt(next);
    setReading(true);
    pages.load(pages.numbers[next]).then(
      (found) => wanted.current === next && (setShown(found), setReading(false)),
      () => wanted.current === next && (setShown(null), setReading(false)),
    );
  };
  const pager = pages ? <Pager numbers={pages.numbers} at={at} onTurn={turn} /> : null;
  const body = shown ? (shown.paper ? <InLibrary paper={shown.paper} pager={pager} /> : <Elsewhere reference={shown} pager={pager} />) : (
    <>
      <Words>
        <p className="text-[13px] text-[var(--color-ink-faint)]">No entry was found for [{pages?.numbers[at]}].</p>
      </Words>
      <Foot buttons={pager} />
    </>
  );
  return (
    <div
      role="dialog"
      aria-label={reference.paper ? "Cited paper, in your library" : "Cited reference"}
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
      className="glass fixed z-40 flex flex-col rounded-[var(--radius-card)] px-3 pb-1.5 pt-2.5"
      style={{ left: place.x, top: place.y, width: CARD_WIDTH, maxHeight: place.room, height: pages ? Math.min(PAGED_HEIGHT, place.room) : undefined, transform: place.below ? undefined : "translateY(-100%)" }}
    >
      <div className={clsx("flex min-h-0 flex-1 flex-col", reading && "opacity-50")}>{body}</div>
    </div>
  );
}

/** The number shown among those cited together, with a button either side to turn to the one before or after it. */
function Pager({ numbers, at, onTurn }: { numbers: number[]; at: number; onTurn: (step: number) => void }) {
  return (
    <div className="mr-1 flex items-center">
      <IconButton label="Previous reference" onClick={() => onTurn(-1)} className={SMALL}>
        <ChevronLeft size={14} strokeWidth={1.7} />
      </IconButton>
      <span className="px-0.5 text-[11px] tabular-nums text-[var(--color-ink-faint)]">
        [{numbers[at]}] {at + 1}/{numbers.length}
      </span>
      <IconButton label="Next reference" onClick={() => onTurn(1)} className={SMALL}>
        <ChevronRight size={14} strokeWidth={1.7} />
      </IconButton>
    </div>
  );
}

/** The card's words: they scroll when the card is shorter than they are; the foot below them stays. */
function Words({ children }: { children: ReactNode }) {
  return <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>;
}

/** The foot of the card: what stands on its left, then its buttons at the right edge. */
function Foot({ children, buttons }: { children?: ReactNode; buttons: ReactNode }) {
  return (
    <div className="-mr-1.5 mt-1.5 flex shrink-0 items-center gap-0.5">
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

function InLibrary({ paper, pager }: { paper: NonNullable<Reference["paper"]>; pager: ReactNode }) {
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
      <Words>
        <p className="text-[14px] leading-snug text-[var(--color-ink)]">{paper.title}</p>
        {meta ? <p className="mt-0.5 truncate text-[12px] text-[var(--color-ink-muted)]">{meta}</p> : null}
      </Words>
      <Foot
        buttons={
          <>
            {pager}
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

function Elsewhere({ reference, pager }: { reference: Reference; pager: ReactNode }) {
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
      <Words>
        <p className="select-text text-[13.5px] leading-relaxed text-[var(--color-ink)]">{text}</p>
      </Words>
      <Foot
        buttons={
          <>
            {pager}
            <CopyButton text={() => text} />
          </>
        }
      >
        {reference.doi ? (
          <a
            href={`https://doi.org/${reference.doi}`}
            target="_blank"
            rel="noreferrer"
            className="text-[13px] text-[var(--color-ink-muted)] hover:text-[var(--color-ink)] hover:underline"
          >
            doi.org/{reference.doi}
          </a>
        ) : null}
      </Foot>
    </>
  );
}
