import { CornerUpLeft } from "lucide-react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Reference } from "../api";
import { citedReference, prepareCitations } from "./citedLookup";
import { CARD_WIDTH, CitationCard, type CardPlace } from "./CitationCard";
import { entryAt, labelOf, linkNumber, mayCite, numberAt, warm } from "./citations";
import { isInternal, linkAt } from "./links";
import { peekImage, resolveTarget } from "./peek";
import type { Tool } from "./Toolbar";

type Strip = { x: number; y: number; below: boolean; url: string; page: number };
type Card = { place: CardPlace; reference: Reference };
/** What the pointer rests on: an internal link, or a bracketed number in the words. */
type Pointed = { link: HTMLAnchorElement | null; n: number | null; span: Element | null; rect: DOMRect };
const WIDTH = 460;

const same = (a: Pointed | null, b: Pointed | null) => a === b || (!!a && !!b && a.link === b.link && a.n === b.n && a.span === b.span);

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
      const token = ++hoverToken.current;
      window.setTimeout(async () => {
        if (token !== hoverToken.current) return;
        const cards = toolNow.current === "cursor";
        let reference: Reference | null = null;
        const link = pointed.link;
        if (link) {
          const href = link.getAttribute("href") ?? "";
          const target = await resolveTarget(pdf, href);
          if (!target || token !== hoverToken.current) return;
          if (cards && mayCite(href)) {
            reference = await lookup(href, async () => {
              const n = linkNumber(link);
              const text = await entryAt(pdf, target);
              const read = text && (n === null || labelOf(text) === null || labelOf(text) === n) ? await citedReference(paper, { text }) : null;
              return read ?? (n === null ? null : await citedReference(paper, { n }));
            });
            if (token !== hoverToken.current) return;
          }
          if (!reference) {
            const url = await peekImage(pdf, target.page, target.top, WIDTH);
            if (token !== hoverToken.current) return;
            const rect = link.getBoundingClientRect();
            const below = rect.top < window.innerHeight / 2;
            setCard(null);
            carded.current = null;
            setShown({ x: Math.min(Math.max(12, rect.left + rect.width / 2 - WIDTH / 2), window.innerWidth - WIDTH - 12), y: below ? rect.bottom + 8 : rect.top - 8, below, url, page: target.page });
            return;
          }
        } else if (cards && pointed.n !== null) {
          const n = pointed.n;
          reference = await lookup(`n:${n}`, () => citedReference(paper, { n }));
        }
        if (!reference || token !== hoverToken.current) return;
        carded.current = pointed;
        setShown(null);
        setCard({ place: cardPlace(link ? link.getBoundingClientRect() : pointed.rect), reference });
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
        let pointed: Pointed | null = link ? { link, n: null, span: null, rect: link.getBoundingClientRect() } : null;
        if (!link && !event.buttons && toolNow.current === "cursor") {
          const number = numberAt(target, clientX, clientY);
          if (number) pointed = { link: null, n: number.n, span: number.span, rect: number.rect };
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
          className="glass pointer-events-none fixed z-40 overflow-hidden rounded-[var(--radius-card)] animate-[rise_160ms_var(--ease)]"
          style={{ left: shown.x, top: shown.y, width: WIDTH, transform: shown.below ? undefined : "translateY(-100%)" }}
        >
          <img src={shown.url} alt={`Page ${shown.page}`} className="block w-full bg-white" />
        </div>
      ) : null}
      {card ? (
        <CitationCard
          reference={card.reference}
          place={card.place}
          onEnter={() => {
            hoverToken.current++;
            window.clearTimeout(hideTimer.current);
          }}
          onLeave={hide}
        />
      ) : null}
      {back !== null ? (
        <button
          type="button"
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
