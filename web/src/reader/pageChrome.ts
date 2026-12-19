/**
 * The reader's page numbers and scrollbar (spec/reader/page-numbers-and-scrollbar.md), kept outside React: every element is written straight from the scroller's own events, so a scroll, a zoom step or a new page layout renders nothing and shows in the same frame.
 *
 * Each page's number floats left of the page, outside it, in 36 px mono faint ink, and takes no room. It sits at the page's bottom and, while that bottom is below the view, stays just above the view's bottom edge within the page's own height (CSS sticky), so it follows the page as it scrolls. Where the space left of the page (to the window's edge, an open contents pane, or the left page of a pair) is too narrow, it fades out. During a zoom gesture, when the pages are scaled as one picture, the numbers take the same scale and shift (three CSS variables on their layer), so they move with the pages.
 *
 * The scroller's own scrollbar is hidden. A capsule thumb on a colourless track stands just right of the pages, from below the top row to the foot. Drag the thumb to scroll; press the track to jump there. There is no horizontal bar: a page zoomed wider than the view pans with Shift + wheel, a trackpad or a finger.
 */
import type { EventBus } from "pdfjs-dist/web/pdf_viewer.mjs";

const NUMBER_GAP = 16;
const DIGIT_PX = 22;
const BAR = 8;
const EDGE = 4;
const PAGE_GAP = 10;
const MIN_THUMB = 40;
const BAR_TOP = 48;
const BAR_FOOT = 12;

/** The page column as a zoom gesture draws it: a point p of the scroller's content stands at `scale * p + (x, y)`. */
export type ZoomFrame = { scale: number; x: number; y: number };

export type PageChrome = {
  /** Follow a zoom gesture's picture; null when the pages stand where pdf.js laid them out. */
  gesture: (frame: ZoomFrame | null) => void;
  /** Which panes lie over the page: a number under the contents pane has no room, and the scrollbar stays left of the notes pane. */
  panes: (left: boolean, right: boolean) => void;
  destroy: () => void;
};

type Box = { page: number; top: number; left: number; width: number; height: number; pair: number };
const STILL: ZoomFrame = { scale: 1, x: 0, y: 0 };

function cssPx(name: string): number {
  return parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)) || 0;
}

export function pageChrome(container: HTMLDivElement, numbers: HTMLDivElement, bars: HTMLDivElement, bus: EventBus): PageChrome {
  const column = container.querySelector<HTMLElement>(".pdfViewer");
  if (!column) throw new Error("the reader's scroller holds no .pdfViewer");
  let boxes: Box[] = [];
  /* A number's element exists only while its page is within a view's height of the view: a zoom step restyles the few that exist, not one for every page of a long book. */
  const cells = new Map<number, HTMLDivElement>();
  const spare: HTMLDivElement[] = [];
  let pagesRight = 0;
  let frame = STILL;
  let pictured = false;
  let leftCover = 0;
  let rightCover = 0;
  let scrollLeft = container.scrollLeft;
  let view = { left: 0, top: 0, right: 0, bottom: 0, clientH: 0, scrollH: 0 };

  const track = document.createElement("div");
  track.className = "pb-bar";
  track.dataset.chrome = "reader-scrollbar";
  const thumb = document.createElement("div");
  track.append(thumb);
  bars.append(track);
  let thumbLength = 0;
  let perPx = 1;
  let trackAt = "";
  let thumbAt = "";
  track.addEventListener("pointerdown", (down) => {
    down.preventDefault();
    if (down.target !== thumb) {
      container.scrollTop = (down.clientY - track.getBoundingClientRect().top - thumbLength / 2) * perPx;
      return;
    }
    const start = down.clientY;
    const from = container.scrollTop;
    const move = (event: PointerEvent) => {
      container.scrollTop = from + (event.clientY - start) * perPx;
    };
    const up = () => {
      thumb.removeEventListener("pointermove", move);
      thumb.removeEventListener("pointerup", up);
      thumb.removeEventListener("pointercancel", up);
    };
    thumb.setPointerCapture(down.pointerId);
    thumb.addEventListener("pointermove", move);
    thumb.addEventListener("pointerup", up);
    thumb.addEventListener("pointercancel", up);
  });

  /* The track stands beside the pages (held inside the view, left of an open notes pane); the thumb moves by a transform, so a scroll lays nothing out. */
  const slide = () => {
    const length = view.bottom - view.top - BAR_TOP - BAR_FOOT;
    const range = view.scrollH - view.clientH;
    const on = range > 1 && length > MIN_THUMB;
    const beside = view.left + frame.scale * pagesRight + frame.x - scrollLeft + PAGE_GAP;
    const x = Math.min(beside, view.right - rightCover - BAR - EDGE);
    const where = on ? `left:${x}px;top:${view.top + BAR_TOP}px;width:${BAR}px;height:${length}px` : "display:none";
    if (where !== trackAt) track.style.cssText = trackAt = where;
    if (!on) return;
    thumbLength = Math.max(MIN_THUMB, (length * view.clientH) / view.scrollH);
    perPx = range / (length - thumbLength);
    const at = Math.min(length - thumbLength, Math.max(0, container.scrollTop / perPx));
    const size = `width:${BAR}px;height:${thumbLength}px;transform:translateY(${at}px)`;
    if (size !== thumbAt) thumb.style.cssText = thumbAt = size;
  };

  const fits = (box: Box) => {
    const toEdge = frame.scale * box.left + frame.x - scrollLeft - leftCover;
    return Math.min(frame.scale * box.pair, toEdge) >= String(box.page).length * DIGIT_PX + NUMBER_GAP + 4;
  };

  const show = () => {
    for (const [i, cell] of cells) cell.toggleAttribute("data-shown", fits(boxes[i]));
  };

  /* The pages near the view, as the zoom gesture's picture shows them, have their numbers; the others give theirs back. */
  const cull = () => {
    const from = (container.scrollTop - view.clientH - frame.y) / frame.scale;
    const to = (container.scrollTop + 2 * view.clientH - frame.y) / frame.scale;
    let low = 0;
    let high = boxes.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (boxes[mid].top + boxes[mid].height < from) low = mid + 1;
      else high = mid;
    }
    const first = Math.max(0, low - 2);
    let last = first;
    while (last < boxes.length && boxes[last].top <= to) last++;
    for (const [i, cell] of cells) {
      if (i >= first && i < last) continue;
      cells.delete(i);
      cell.remove();
      spare.push(cell);
    }
    for (let i = first; i < last; i++) {
      if (cells.has(i)) continue;
      const box = boxes[i];
      let cell = spare.pop();
      if (!cell) {
        cell = document.createElement("div");
        cell.className = "pb-number";
        cell.append(document.createElement("span"));
      }
      cell.style.cssText = `--t:${box.top}px;--l:${box.left}px;--h:${box.height}px`;
      (cell.firstChild as HTMLElement).textContent = String(box.page);
      cell.toggleAttribute("data-shown", fits(box));
      numbers.append(cell);
      cells.set(i, cell);
    }
  };

  /* Every page's box in the scroller's content, read where pdf.js has laid the pages out (never from a gesture's scaled picture). */
  const place = () => {
    if (pictured) return;
    const base = container.getBoundingClientRect();
    const top = container.scrollTop;
    scrollLeft = container.scrollLeft;
    view = { left: base.left, top: base.top, right: base.right, bottom: base.bottom, clientH: container.clientHeight, scrollH: container.scrollHeight };
    const found: Box[] = [];
    pagesRight = 0;
    for (const div of column.querySelectorAll<HTMLElement>(".page[data-page-number]")) {
      const r = div.getBoundingClientRect();
      const box = { page: Number(div.dataset.pageNumber), top: r.top - base.top + top, left: r.left - base.left + scrollLeft, width: r.width, height: r.height, pair: Infinity };
      const before = found[found.length - 1];
      if (before && Math.abs(before.top - box.top) < 1 && before.left < box.left) box.pair = box.left - before.left - before.width;
      pagesRight = Math.max(pagesRight, box.left + box.width);
      found.push(box);
    }
    boxes = found;
    for (const cell of cells.values()) {
      cell.remove();
      spare.push(cell);
    }
    cells.clear();
    cull();
    slide();
  };

  const onScroll = () => {
    cull();
    if (container.scrollLeft !== scrollLeft) {
      scrollLeft = container.scrollLeft;
      show();
    }
    slide();
  };

  const resized = new ResizeObserver(place);
  resized.observe(column);
  resized.observe(container);
  container.addEventListener("scroll", onScroll, { passive: true });
  bus.on("pagesinit", place);
  bus.on("scalechanging", place);
  place();

  return {
    gesture: (next) => {
      frame = next ?? STILL;
      pictured = Boolean(next);
      if (next) {
        numbers.style.setProperty("--z", String(next.scale));
        numbers.style.setProperty("--zx", `${next.x}px`);
        numbers.style.setProperty("--zy", `${next.y}px`);
      } else {
        numbers.style.removeProperty("--z");
        numbers.style.removeProperty("--zx");
        numbers.style.removeProperty("--zy");
      }
      cull();
      show();
      slide();
    },
    panes: (left, right) => {
      leftCover = left ? cssPx("--rail-w") : 0;
      rightCover = right ? cssPx("--panel-w") + 12 : 0;
      show();
      slide();
    },
    destroy: () => {
      resized.disconnect();
      container.removeEventListener("scroll", onScroll);
      bus.off("pagesinit", place);
      bus.off("scalechanging", place);
      for (const cell of cells.values()) cell.remove();
      track.remove();
    },
  };
}
