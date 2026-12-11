import { CornerUpLeft } from "lucide-react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { isInternal, linkAt } from "./links";
import { peekImage, resolveTarget } from "./peek";

type Shown = { x: number; y: number; below: boolean; url: string; page: number };
const WIDTH = 460;

/**
 * Pointing at an internal link shows where it leads; following one leaves a Back chip that returns to the line the
 * reader left (the jump back and forth that Preview and Zotero readers ask for).
 */
export function usePeek(container: React.RefObject<HTMLDivElement | null>, pdf: PDFDocumentProxy | null): ReactNode {
  const [shown, setShown] = useState<Shown | null>(null);
  const [back, setBack] = useState<number | null>(null);
  const hideTimer = useRef<number | undefined>(undefined);
  const hoverToken = useRef(0);

  useEffect(() => {
    const element = container.current;
    if (!element || !pdf) return;
    const linkOf = (target: EventTarget | null) =>
      (target as HTMLElement | null)?.closest?.<HTMLAnchorElement>(".annotationLayer a[href^='#']") ?? null;
    let hovered: HTMLAnchorElement | null = null;
    let frame = 0;
    const enter = (link: HTMLAnchorElement) => {
      window.clearTimeout(hideTimer.current);
      if (!isInternal(link)) return;
      const token = ++hoverToken.current;
      const rect = link.getBoundingClientRect();
      window.setTimeout(async () => {
        if (token !== hoverToken.current) return;
        const target = await resolveTarget(pdf, link.getAttribute("href") ?? "");
        if (!target || token !== hoverToken.current) return;
        const url = await peekImage(pdf, target.page, target.top, WIDTH);
        if (token !== hoverToken.current) return;
        const below = rect.top < window.innerHeight / 2;
        setShown({ x: Math.min(Math.max(12, rect.left + rect.width / 2 - WIDTH / 2), window.innerWidth - WIDTH - 12), y: below ? rect.bottom + 8 : rect.top - 8, below, url, page: target.page });
      }, 220);
    };
    const leave = () => {
      hoverToken.current++;
      hideTimer.current = window.setTimeout(() => setShown(null), 160);
    };
    /* Links take no pointer events (styles.css), so the one pointed at is found by position, once a frame. */
    const move = (event: MouseEvent) => {
      if (frame) return;
      const { target, clientX, clientY } = event;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const link = event.buttons ? null : linkAt(target, clientX, clientY);
        if (link === hovered) return;
        hovered?.classList.remove("pb-link-on");
        if (hovered) leave();
        hovered = link;
        link?.classList.add("pb-link-on");
        if (link) enter(link);
      });
    };
    const out = (event: MouseEvent) => {
      if (event.relatedTarget && element.contains(event.relatedTarget as Node)) return;
      hovered?.classList.remove("pb-link-on");
      if (hovered) leave();
      hovered = null;
    };
    const click = (event: MouseEvent) => {
      if (!linkOf(event.target)) return;
      hoverToken.current++;
      setShown(null);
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
  }, [container, pdf]);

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
