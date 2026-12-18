/**
 * The reader's page numbers and scrollbars, after folio's page column (spec/reader/page-numbers-and-scrollbar.md).
 *
 * Each page's number floats left of the page, outside it, in 36 px mono faint ink: it takes no room, so the pages stay centred as if it were not there. It sits at the page's bottom and, while that bottom is below the view, stays at the view's foot (the scroller's bottom padding, clear of the toolbar) within the page's own height, so it follows the page as it scrolls. Where the space left of the page (to the window's edge, an open contents pane, or the left page of a pair) is too narrow, it fades out.
 *
 * The scroller's own scrollbar is hidden, since it would run under the top row and the notes pane; a capsule thumb on a colourless track is drawn instead, just right of the pages, from below the top row to above the toolbar, and a horizontal one above the toolbar while the pages are wider than the view. Drag a thumb to scroll; press the track to jump there.
 */
import { useEffect, useState, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import type { EventBus } from "pdfjs-dist/web/pdf_viewer.mjs";

const NUMBER_GAP = 16;
const DIGIT_PX = 22;
const BAR = 8;
const EDGE = 4;
const PAGE_GAP = 10;
const MIN_THUMB = 40;
const BAR_TOP = 48;
const BAR_BOTTOM = 72;

type PageBox = { page: number; top: number; left: number; width: number; height: number; room: number };

type Scroll = { rect: DOMRect; top: number; left: number; scrollH: number; scrollW: number; clientH: number; clientW: number };

/** Whether `page` fits in `room` px left of its page, its gap included. */
function numberFits(page: number, room: number): boolean {
  return room >= String(page).length * DIGIT_PX + NUMBER_GAP + 4;
}

function cssPx(name: string): number {
  return parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)) || 0;
}

/** Every page's box in the scroller's content, and the room left of it to the page beside it in a pair (or Infinity: room then runs to the view's edge). Measured when pdf.js lays the pages out, never while a zoom gesture scales them as a picture. */
function usePageBoxes(container: RefObject<HTMLDivElement | null>, bus: EventBus | null): { boxes: PageBox[]; zooming: boolean } {
  const [boxes, setBoxes] = useState<PageBox[]>([]);
  const [zooming, setZooming] = useState(false);
  useEffect(() => {
    const element = container.current;
    const column = element?.querySelector<HTMLElement>(".pdfViewer");
    if (!element || !column || !bus) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      if (column.style.transform) return;
      const base = element.getBoundingClientRect();
      const found: PageBox[] = [];
      for (const div of column.querySelectorAll<HTMLElement>(".page[data-page-number]")) {
        const r = div.getBoundingClientRect();
        found.push({ page: Number(div.dataset.pageNumber), top: r.top - base.top + element.scrollTop, left: r.left - base.left + element.scrollLeft, width: r.width, height: r.height, room: Infinity });
      }
      for (let i = 1; i < found.length; i++) {
        const before = found[i - 1];
        if (Math.abs(before.top - found[i].top) < 1 && before.left < found[i].left) found[i].room = found[i].left - before.left - before.width;
      }
      setBoxes(found);
    };
    const soon = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    const gesture = new MutationObserver(() => {
      const scaled = Boolean(column.style.transform);
      setZooming(scaled);
      if (!scaled) soon();
    });
    gesture.observe(column, { attributes: true, attributeFilter: ["style"] });
    const resized = new ResizeObserver(soon);
    resized.observe(column);
    resized.observe(element);
    bus.on("pagesinit", soon);
    bus.on("scalechanging", soon);
    bus.on("spreadmodechanged", soon);
    soon();
    return () => {
      cancelAnimationFrame(frame);
      gesture.disconnect();
      resized.disconnect();
      bus.off("pagesinit", soon);
      bus.off("scalechanging", soon);
      bus.off("spreadmodechanged", soon);
    };
  }, [container, bus]);
  return { boxes, zooming };
}

/** Follow the scroller's position and size. */
function useScroll(container: RefObject<HTMLDivElement | null>, bus: EventBus | null): Scroll | null {
  const [scroll, setScroll] = useState<Scroll | null>(null);
  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const read = () => setScroll({ rect: element.getBoundingClientRect(), top: element.scrollTop, left: element.scrollLeft, scrollH: element.scrollHeight, scrollW: element.scrollWidth, clientH: element.clientHeight, clientW: element.clientWidth });
    read();
    const resized = new ResizeObserver(read);
    resized.observe(element);
    for (const child of element.children) resized.observe(child);
    element.addEventListener("scroll", read, { passive: true });
    addEventListener("resize", read);
    return () => {
      resized.disconnect();
      element.removeEventListener("scroll", read);
      removeEventListener("resize", read);
    };
  }, [container, bus]);
  return scroll;
}

/** How far the scroller is scrolled across; vertical scrolling changes nothing here, so the numbers are not drawn again for it. */
function useScrollLeft(container: RefObject<HTMLDivElement | null>): number {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const read = () => setLeft(element.scrollLeft);
    element.addEventListener("scroll", read, { passive: true });
    return () => element.removeEventListener("scroll", read);
  }, [container]);
  return left;
}

/** One number, in a column as tall as its page against the page's left edge; it sticks to the foot of the scroller's padding box. */
function PageNumber({ box, shown }: { box: PageBox; shown: boolean }) {
  return (
    <div aria-hidden className="pointer-events-none absolute flex flex-col items-end justify-end" style={{ top: box.top, left: box.left - NUMBER_GAP, height: box.height, width: 0 }}>
      <span
        data-chrome="page-number"
        data-shown={shown}
        className="sticky bottom-0 block select-none whitespace-nowrap text-right font-[family-name:var(--font-mono)] text-[36px] font-medium leading-none tabular-nums text-[var(--color-ink-faint)] transition-opacity duration-200 motion-reduce:transition-none"
        style={{ opacity: shown ? 1 : 0 }}
      >
        {box.page}
      </span>
    </div>
  );
}

/** One bar: its track along `length` px, the thumb for `offset` of the scrollable px. */
function Bar({ axis, x, y, length, view, total, offset, onScroll }: { axis: "y" | "x"; x: number; y: number; length: number; view: number; total: number; offset: number; onScroll: (to: number) => void }) {
  const range = total - view;
  if (range <= 1 || length <= MIN_THUMB) return null;
  const thumb = Math.max(MIN_THUMB, (length * view) / total);
  const at = ((length - thumb) * offset) / range;
  const perPx = range / (length - thumb);
  const along = (e: { clientX: number; clientY: number }) => (axis === "y" ? e.clientY : e.clientX);
  const drag = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const start = along(e);
    const from = offset;
    const move = (m: PointerEvent) => onScroll(from + (along(m) - start) * perPx);
    const up = () => {
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
    };
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
  };
  const jump = (e: ReactPointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    onScroll((along(e) - (axis === "y" ? r.top : r.left) - thumb / 2) * perPx);
  };
  const track = axis === "y" ? { left: x, top: y, width: BAR, height: length } : { left: x, top: y, width: length, height: BAR };
  const knob = axis === "y" ? { top: at, height: thumb, width: BAR } : { left: at, width: thumb, height: BAR };
  return (
    <div data-chrome={`reader-scrollbar-${axis}`} className="group fixed z-[25]" style={track} onPointerDown={jump}>
      <div className="absolute rounded-full bg-[var(--color-ink)] opacity-25 transition-opacity duration-[120ms] group-hover:opacity-40" style={knob} onPointerDown={drag} />
    </div>
  );
}

/** The page numbers, placed inside the scroller so they scroll with the pages. */
export function PageNumbers({ container, bus, leftOpen }: { container: RefObject<HTMLDivElement | null>; bus: EventBus | null; leftOpen: boolean }) {
  const { boxes, zooming } = usePageBoxes(container, bus);
  const scrollLeft = useScrollLeft(container);
  const covered = leftOpen ? 8 + cssPx("--rail-w") : 0;
  const numbers = [];
  for (const box of boxes) {
    const toEdge = box.left - scrollLeft - covered;
    numbers.push(<PageNumber key={box.page} box={box} shown={!zooming && numberFits(box.page, Math.min(box.room, toEdge))} />);
  }
  return <div className="pointer-events-none absolute left-0 top-0 h-0 w-0">{numbers}</div>;
}

/** The scroller's two bars, placed from its box, the pages' right edge and the top row and toolbar it stays clear of. */
export function Scrollbars({ container, bus, rightOpen }: { container: RefObject<HTMLDivElement | null>; bus: EventBus | null; rightOpen: boolean }) {
  const scroll = useScroll(container, bus);
  const { boxes } = usePageBoxes(container, bus);
  const element = container.current;
  if (!scroll || !element) return null;
  let pagesRight = 0;
  for (const box of boxes) pagesRight = Math.max(pagesRight, box.left + box.width);
  const viewRight = scroll.rect.right - (rightOpen ? cssPx("--panel-w") + 12 : 0);
  const x = Math.min(scroll.rect.left + pagesRight - scroll.left + PAGE_GAP, viewRight - BAR - EDGE);
  return (
    <>
      <Bar axis="y" x={x} y={scroll.rect.top + BAR_TOP} length={scroll.rect.height - BAR_TOP - BAR_BOTTOM} view={scroll.clientH} total={scroll.scrollH} offset={scroll.top} onScroll={(to) => (element.scrollTop = to)} />
      <Bar axis="x" x={scroll.rect.left + 12} y={scroll.rect.bottom - BAR_BOTTOM + EDGE} length={viewRight - scroll.rect.left - 24} view={scroll.clientW} total={scroll.scrollW} offset={scroll.left} onScroll={(to) => (element.scrollLeft = to)} />
    </>
  );
}
