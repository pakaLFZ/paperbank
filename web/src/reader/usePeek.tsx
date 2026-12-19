import clsx from "clsx";
import { CornerUpLeft } from "lucide-react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Reference } from "../api";
import { citedReference, prepareCitations } from "./citedLookup";
import { CARD_WIDTH, CitationCard, type CardPlace, type Pages } from "./CitationCard";
import { entryAt, entryNumbered, figureAt, labelOf, linkFigure, linkGroup, mayCite, numberAt, warm } from "./citations";
import { figurePicture, type FigureRef } from "./figures";
import { FigureViewer, type Shown } from "./FigureViewer";
import { isInternal, linkAt } from "./links";
import { peekImage, resolveTarget } from "./peek";
import type { Tool } from "./Toolbar";

/** A picture beside what was pointed at, with its page and where on it the picture starts, for its Go to page foot. */
type Strip = { x: number; y: number; below: boolean; url: string; width: number; alt: string; goto?: { page: number; at: number }; caption?: string; figure?: Shown };
type Card = { place: CardPlace; reference: Reference; pages: Pages | null };
/** What the pointer rests on: an internal link, a bracketed number in the words (with the rest of its group), or a mention of a figure. */
type Pointed = { link: HTMLAnchorElement | null; n: number | null; group: number[]; figure: FigureRef | null; span: Element | null; rect: DOMRect };
const WIDTH = 460;
/** The tallest a figure is shown, in CSS pixels. */
const FIGURE_HEIGHT = 420;

const same = (a: Pointed | null, b: Pointed | null) =>
  a === b || (!!a && !!b && a.link === b.link && a.n === b.n && a.span === b.span && a.figure?.n === b.figure?.n && a.figure?.panel === b.figure?.panel);

/** Where a picture stands beside what was pointed at: below it in the top half of the window, above it otherwise. */
function stripAt(rect: DOMRect, url: string, width: number, alt: string, goto?: Strip["goto"], more?: Pick<Strip, "caption" | "figure">): Strip {
  const below = rect.top < window.innerHeight / 2;
  return { x: Math.min(Math.max(12, rect.left + rect.width / 2 - width / 2), window.innerWidth - width - 12), y: below ? rect.bottom + 8 : rect.top - 8, below, url, width, alt, goto, ...more };
}

function cardPlace(rect: DOMRect): CardPlace {
  const below = rect.top < window.innerHeight / 2;
  const x = Math.min(Math.max(12, rect.left + rect.width / 2 - CARD_WIDTH / 2), window.innerWidth - CARD_WIDTH - 12);
  return below ? { x, y: rect.bottom + 8, below, room: window.innerHeight - rect.bottom - 20 } : { x, y: rect.top - 8, below, room: rect.top - 56 };
}

/**
 * Pointing at an internal link shows where it leads; following one leaves a Back chip that returns to the line the
 * reader left (the jump back and forth that Preview and Zotero readers ask for). With the plain cursor, pointing at a
 * citation shows its reference as a card instead (spec/reader/citations.md), which stays while the pointer moves onto it.
 */
export function usePeek(container: React.RefObject<HTMLDivElement | null>, pdf: PDFDocumentProxy | null, paper: string, tool: Tool): ReactNode {
  const [shown, setShown] = useState<Strip | null>(null);
  const [card, setCard] = useState<Card | null>(null);
  const [back, setBack] = useState<number | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [viewing, setViewing] = useState<Shown | null>(null);
  const hideTimer = useRef<number | undefined>(undefined);
  const hoverToken = useRef(0);
  const carded = useRef<Pointed | null>(null);
  const toolNow = useRef(tool);
  toolNow.current = tool;

  const hide = () => {
    window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => {
      setShown(null);
      setCard(null);
      carded.current = null;
    }, 160);
  };
  const close = () => {
    hoverToken.current++;
    window.clearTimeout(hideTimer.current);
    setCard(null);
    carded.current = null;
  };

  useEffect(() => prepareCitations(paper), [paper]);

  /* A figure's foot scrolls the paper to where the figure stands, leaving the Back chip to return to the line the reader left. */
  const goTo = (page: number, at: number) => {
    const element = container.current;
    const sheet = element?.querySelector<HTMLElement>(`.page[data-page-number="${page}"]`);
    if (!element || !sheet) return;
    const box = sheet.getBoundingClientRect();
    setBack(element.scrollTop);
    element.scrollTo({ top: element.scrollTop + box.top - element.getBoundingClientRect().top + at * box.height - 24, behavior: "smooth" });
    setShown(null);
  };
  const keep = () => {
    hoverToken.current++;
    window.clearTimeout(hideTimer.current);
  };

  useEffect(() => {
    const element = container.current;
    if (!element || !pdf) return;
    const linkOf = (target: EventTarget | null) =>
      (target as HTMLElement | null)?.closest?.<HTMLAnchorElement>(".annotationLayer a[href^='#']") ?? null;
    const references = new Map<string, Promise<Reference | null>>();
    const lookup = (key: string, ask: () => Promise<Reference | null>) => {
      let found = references.get(key);
      if (!found) {
        found = ask().catch(() => {
          references.delete(key);
          return null;
        });
        references.set(key, found);
      }
      return found;
    };
    let hovered: Pointed | null = null;
    let frame = 0;
    const enter = (pointed: Pointed) => {
      window.clearTimeout(hideTimer.current);
      if (same(pointed, carded.current)) return;
      if (pointed.link && !isInternal(pointed.link)) return;
      if (pointed.link && toolNow.current === "cursor") warm(pdf);
      const showStrip = (strip: Strip) => {
        setCard(null);
        carded.current = null;
        setShown(strip);
      };
      /* Entry k of a numbered list: its words read from the PDF, else the registry's reference of that number. */
      const numberedReference = (k: number) =>
        lookup(`n:${k}`, async () => {
          const text = await entryNumbered(pdf, k);
          return (text ? await citedReference(paper, { text }) : null) ?? (await citedReference(paper, { n: k }));
        });
      const pagesOf = (n: number | null, group: number[], first: Reference): Pages | null =>
        n !== null && group.length > 1 && group.includes(n) ? { numbers: group, at: group.indexOf(n), load: (k) => (k === n ? Promise.resolve(first) : numberedReference(k)) } : null;
      const token = ++hoverToken.current;
      window.setTimeout(async () => {
        if (token !== hoverToken.current) return;
        const cards = toolNow.current === "cursor";
        let reference: Reference | null = null;
        let pages: Pages | null = null;
        const link = pointed.link;
        if (link) {
          const href = link.getAttribute("href") ?? "";
          const target = await resolveTarget(pdf, href);
          if (!target || token !== hoverToken.current) return;
          const figure = linkFigure(link, /^#?figure\./i.test(href));
          if (figure) {
            const picture = await figurePicture(pdf, figure, target.page, WIDTH, FIGURE_HEIGHT);
            if (token !== hoverToken.current) return;
            if (picture) return showStrip(stripAt(link.getBoundingClientRect(), picture.url, Math.max(picture.width, 220), `Figure ${figure.n}${figure.panel ?? ""}`, picture, { caption: picture.caption, figure: { ref: figure, page: picture.page } }));
          }
          if (cards && mayCite(href)) {
            const grouped = linkGroup(link);
            reference = await lookup(href, async () => {
              const n = grouped?.n ?? null;
              const text = await entryAt(pdf, target);
              const read = text && (n === null || labelOf(text) === null || labelOf(text) === n) ? await citedReference(paper, { text }) : null;
              return read ?? (n === null ? null : await citedReference(paper, { n }));
            });
            if (token !== hoverToken.current) return;
            if (reference && grouped) pages = pagesOf(grouped.n, grouped.group, reference);
          }
          if (!reference) {
            const [url, sheet] = await Promise.all([peekImage(pdf, target.page, target.top, WIDTH), pdf.getPage(target.page)]);
            if (token !== hoverToken.current) return;
            const [, low, , high] = sheet.view;
            const at = target.top === null ? 0 : Math.min(Math.max((high - target.top) / (high - low), 0), 1);
            return showStrip(stripAt(link.getBoundingClientRect(), url, WIDTH, `Page ${target.page}`, { page: target.page, at }));
          }
        } else if (cards && pointed.n !== null) {
          reference = await numberedReference(pointed.n);
          if (reference) pages = pagesOf(pointed.n, pointed.group, reference);
        } else if (cards && pointed.figure) {
          const page = Number(pointed.span?.closest<HTMLElement>(".page")?.dataset.pageNumber ?? 1);
          const picture = await figurePicture(pdf, pointed.figure, page, WIDTH, FIGURE_HEIGHT);
          if (!picture || token !== hoverToken.current) return;
          return showStrip(stripAt(pointed.rect, picture.url, Math.max(picture.width, 220), `Figure ${pointed.figure.n}${pointed.figure.panel ?? ""}`, picture, { caption: picture.caption, figure: { ref: pointed.figure, page: picture.page } }));
        }
        if (!reference || token !== hoverToken.current) return;
        carded.current = pointed;
        setShown(null);
        setCard({ place: cardPlace(link ? link.getBoundingClientRect() : pointed.rect), reference, pages });
      }, 220);
    };
    const leave = () => {
      hoverToken.current++;
      hide();
    };
    /* Links take no pointer events (styles.css), so the one pointed at is found by position, once a frame. */
    const move = (event: MouseEvent) => {
      if (frame) return;
      const { target, clientX, clientY } = event;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const link = event.buttons ? null : linkAt(target, clientX, clientY);
        let pointed: Pointed | null = link ? { link, n: null, group: [], figure: null, span: null, rect: link.getBoundingClientRect() } : null;
        if (!link && !event.buttons && toolNow.current === "cursor") {
          const number = numberAt(target, clientX, clientY);
          if (number) pointed = { link: null, n: number.n, group: number.group, figure: null, span: number.span, rect: number.rect };
          const figure = number ? null : figureAt(target, clientX, clientY);
          if (figure) pointed = { link: null, n: null, group: [], figure: figure.ref, span: figure.span, rect: figure.rect };
        }
        if (same(pointed, hovered)) return;
        hovered?.link?.classList.remove("pb-link-on");
        if (hovered) leave();
        hovered = pointed;
        pointed?.link?.classList.add("pb-link-on");
        if (pointed) enter(pointed);
      });
    };
    const out = (event: MouseEvent) => {
      if (event.relatedTarget && element.contains(event.relatedTarget as Node)) return;
      hovered?.link?.classList.remove("pb-link-on");
      if (hovered) leave();
      hovered = null;
    };
    const click = (event: MouseEvent) => {
      if (!linkOf(event.target)) return;
      hoverToken.current++;
      setShown(null);
      setCard(null);
      carded.current = null;
      setBack(element.scrollTop);
    };
    element.addEventListener("mousemove", move);
    element.addEventListener("mouseout", out);
    element.addEventListener("click", click, true);
    return () => {
      cancelAnimationFrame(frame);
      element.removeEventListener("mousemove", move);
      element.removeEventListener("mouseout", out);
      element.removeEventListener("click", click, true);
    };
  }, [container, pdf, paper]);

  /* The Back chip stays while the paper lands where it was sent; once the reader moves the page after that, it fades out. */
  useEffect(() => {
    const element = container.current;
    setLeaving(false);
    if (back === null || !element) return;
    let armed = false;
    let landing = window.setTimeout(() => (armed = true), 700);
    let gone: number | undefined;
    const moved = () => {
      if (!armed) {
        window.clearTimeout(landing);
        landing = window.setTimeout(() => (armed = true), 300);
        return;
      }
      element.removeEventListener("scroll", moved);
      setLeaving(true);
      gone = window.setTimeout(() => setBack(null), 400);
    };
    element.addEventListener("scroll", moved, { passive: true });
    return () => {
      window.clearTimeout(landing);
      window.clearTimeout(gone);
      element.removeEventListener("scroll", moved);
    };
  }, [back, container]);

  /* A card closes on Esc, a scroll, a zoom (Ctrl + wheel, a pinch, Ctrl + = / - / 0), a right click (the link's menu takes its place) and a drawing tool chosen. */
  useEffect(() => {
    const element = container.current;
    if (!card || !element) return;
    if (tool !== "cursor") return close();
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape" || ((event.ctrlKey || event.metaKey) && ["=", "+", "-", "0"].includes(event.key))) close();
    };
    window.addEventListener("keydown", key);
    element.addEventListener("scroll", close, { passive: true });
    element.addEventListener("wheel", close, { passive: true });
    element.addEventListener("gesturestart", close);
    element.addEventListener("contextmenu", close);
    return () => {
      window.removeEventListener("keydown", key);
      element.removeEventListener("scroll", close);
      element.removeEventListener("wheel", close);
      element.removeEventListener("gesturestart", close);
      element.removeEventListener("contextmenu", close);
    };
  }, [card, tool, container]);

  return (
    <>
      {shown ? (
        <div
          onMouseEnter={shown.goto ? keep : undefined}
          onMouseLeave={shown.goto ? hide : undefined}
          className={clsx("glass fixed z-40 overflow-hidden rounded-[var(--radius-card)]", !shown.goto && "pointer-events-none")}
          style={{ left: shown.x, top: shown.y, width: shown.width, transform: shown.below ? undefined : "translateY(-100%)" }}
        >
          {shown.figure ? (
            <button type="button" aria-label={`Show ${shown.alt} full screen`} onClick={() => (setViewing(shown.figure!), setShown(null))} className="block w-full cursor-zoom-in">
              <img src={shown.url} alt={shown.alt} className="mx-auto block max-w-full bg-white" />
            </button>
          ) : (
            <img src={shown.url} alt={shown.alt} className="mx-auto block max-w-full bg-white" />
          )}
          {shown.caption ? <p className="max-h-28 overflow-y-auto border-t border-[var(--color-line)] px-3 py-2 text-[12px] leading-snug text-[var(--color-ink-muted)]">{shown.caption}</p> : null}
          {shown.goto ? <FigureFoot label={shown.alt} page={shown.goto.page} onGo={() => goTo(shown.goto!.page, shown.goto!.at)} /> : null}
        </div>
      ) : null}
      {card ? (
        <CitationCard
          reference={card.reference}
          pages={card.pages}
          place={card.place}
          onEnter={keep}
          onLeave={hide}
        />
      ) : null}
      {viewing && pdf ? <FigureViewer pdf={pdf} shown={viewing} onClose={() => setViewing(null)} /> : null}
      {back !== null ? (
        <button
          type="button"
          style={{ opacity: leaving ? 0 : 1, transition: "opacity 400ms var(--ease)" }}
          onClick={() => {
            container.current?.scrollTo({ top: back });
            setBack(null);
          }}
          className="glass fixed bottom-20 left-1/2 z-30 inline-flex h-9 -translate-x-1/2 items-center gap-2 rounded-[var(--radius-menu)] px-3 text-[13px] animate-[rise_160ms_var(--ease)]"
        >
          <CornerUpLeft size={14} strokeWidth={1.8} />
          Back
        </button>
      ) : null}
    </>
  );
}

/** Under a picture of a figure or of the page a link leads to: what it is and where, and a button that scrolls the paper there. */
function FigureFoot({ label, page, onGo }: { label: string; page: number; onGo: () => void }) {
  return (
    <div className="flex items-center gap-2 border-t border-[var(--color-line)] py-1 pl-3 pr-1">
      <span className="min-w-0 flex-1 truncate text-[11px] text-[var(--color-ink-faint)]">{label.startsWith("Page") ? label : `${label} · page ${page}`}</span>
      <button
        type="button"
        onClick={onGo}
        className="inline-flex h-7 items-center rounded-[var(--radius-control)] px-2 text-[12px] text-[var(--color-ink-muted)] hover:bg-[var(--color-hover)] hover:text-[var(--color-ink)]"
      >
        Go to page {page}
      </button>
    </div>
  );
}
