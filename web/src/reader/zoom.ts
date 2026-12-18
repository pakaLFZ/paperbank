import type { PDFViewer } from "pdfjs-dist/web/pdf_viewer.mjs";
import { centreZoomOut } from "./zoomPrefs";

/* A zoom gesture scales the pages already drawn as one picture: a CSS transform of the page column, done on the GPU, so each step shows in the next frame and nothing is laid out or drawn meanwhile. Once the gesture has paused this long, pdf.js takes the new scale once and draws the pages sharp, and the view is scrolled so the point of the page under the pointer stays where the picture showed it. With "Centre pages when zoomed out" on (Settings, the default) a page narrower than the view is centred, as pdf.js lays it out. With it off, it is not centred: it stays where the gesture left it (the column is shifted by `left`, as far as scrolling cannot do it), so the spot the eye is on never jumps. Fitting the page again takes the shift off (useViewer's `fit`). */
const SETTLE_MS = 180;
const MIN_SCALE = 0.1;
const MAX_SCALE = 10;

export type GestureZoom = {
  /** Scale by `factor` about the point (x, y) on screen. */
  step: (factor: number, x: number, y: number) => void;
  /** Hand the scale shown to pdf.js now. */
  settle: () => void;
  stop: () => void;
};

/** `onPicture` hears where the picture stands at every painted step (a point p of the scroller's content is drawn at scale * p + (x, y)), and null when the pages stand unscaled again, so what floats beside the pages can follow in the same frame. */
export function gestureZoom(viewer: PDFViewer, onScale: (scale: number) => void, onPicture?: (picture: { scale: number; x: number; y: number } | null) => void): GestureZoom {
  const container = viewer.container;
  const column = viewer.viewer as HTMLElement;
  let scale = 1;
  let tx = 0;
  let ty = 0;
  let pages: { left: number; width: number } | null = null;
  let origin: [number, number] = [0, 0];
  let pointer: [number, number] = [0, 0];
  let target = 0;
  let timer: number | undefined;
  let frame = 0;
  let centre = true;

  const paint = () => {
    frame = 0;
    const still = scale === 1 && tx === 0 && ty === 0;
    column.style.transform = still ? "" : `translate(${tx}px, ${ty}px) scale(${scale})`;
    onPicture?.(still ? null : { scale, x: origin[0] + tx - scale * origin[0], y: origin[1] + ty - scale * origin[1] });
  };

  const settle = () => {
    window.clearTimeout(timer);
    cancelAnimationFrame(frame);
    frame = 0;
    if (!pages) return;
    const [x, y] = pointer;
    paint();
    const held = nearestPage(column, x, y);
    const shown = held?.getBoundingClientRect();
    const changed = Math.abs(scale - 1) > 1e-6;
    scale = 1;
    tx = 0;
    ty = 0;
    pages = null;
    column.style.transform = "";
    column.style.willChange = "";
    onPicture?.(null);
    if (!changed) return;
    viewer.currentScale = target;
    if (!held || !shown) return;
    shiftColumn(column, 0);
    const now = held.getBoundingClientRect();
    if (centre) {
      container.scrollLeft += now.left + ((x - shown.left) / shown.width) * now.width - x;
      container.scrollTop += now.top + ((y - shown.top) / shown.height) * now.height - y;
      return;
    }
    const wanted = x - ((x - shown.left) / shown.width) * now.width;
    const before = container.scrollLeft;
    const room = Math.max(container.scrollWidth - container.clientWidth, 0);
    container.scrollLeft = Math.min(Math.max(before + now.left - wanted, 0), room);
    shiftColumn(column, Math.round(wanted - now.left + (container.scrollLeft - before)));
    container.scrollTop += now.top + ((y - shown.top) / shown.height) * now.height - y;
  };

  const step = (factor: number, x: number, y: number) => {
    const base = viewer.currentScale;
    if (!base) return;
    const box = container.getBoundingClientRect();
    if (!pages) {
      const at = column.getBoundingClientRect();
      const first = column.querySelector<HTMLElement>(".page")?.closest<HTMLElement>(".spread") ?? column.querySelector<HTMLElement>(".page");
      const edge = first?.getBoundingClientRect();
      origin = [at.left - box.left + container.scrollLeft, at.top - box.top + container.scrollTop];
      pages = edge ? { left: edge.left - at.left, width: edge.width } : { left: 0, width: container.clientWidth };
      column.style.transformOrigin = "0 0";
      column.style.willChange = "transform";
    }
    target = Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.round(base * scale * factor * 100) / 100));
    const next = target / base;
    const f = next / scale;
    const left = box.left + origin[0] - container.scrollLeft;
    const top = box.top + origin[1] - container.scrollTop;
    tx = x - left + f * (tx - (x - left));
    ty = Math.min(container.scrollTop, y - top + f * (ty - (y - top)));
    scale = next;
    pointer = [x, y];
    centre = centreZoomOut();
    if (centre && scale * pages.width <= container.clientWidth) tx = box.left + container.clientWidth / 2 - left - scale * (pages.left + pages.width / 2);
    if (!frame) frame = requestAnimationFrame(paint);
    onScale(target);
    window.clearTimeout(timer);
    timer = window.setTimeout(settle, SETTLE_MS);
  };

  return {
    step,
    settle,
    stop: () => {
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
      column.style.transform = "";
      column.style.willChange = "";
      onPicture?.(null);
    },
  };
}

/** Stand the page column `by` pixels right of where pdf.js lays it out (0: where it lays it out). */
export function shiftColumn(column: HTMLElement, by: number): void {
  column.style.position = by ? "relative" : "";
  column.style.left = by ? `${by}px` : "";
}

/** The page drawn nearest to the point (x, y) on screen. */
function nearestPage(column: HTMLElement, x: number, y: number): HTMLElement | null {
  let best: HTMLElement | null = null;
  let bestDistance = Infinity;
  for (const page of column.querySelectorAll<HTMLElement>(".page")) {
    const r = page.getBoundingClientRect();
    const distance = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
    if (distance < bestDistance) {
      best = page;
      bestDistance = distance;
    }
    if (distance === 0) break;
  }
  return best;
}
