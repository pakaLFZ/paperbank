import type { PDFDocumentProxy } from "pdfjs-dist";
import { toast } from "../ui/toast";
import { clampPoint, toPage, type Box } from "./geometry";
import { shotOf } from "./shot";

/*
 * Dragging with the middle button (the scroll wheel pressed) frames an area of a page, and on release a sharp picture
 * of it (drawn from the PDF, as an area note's is: shot.ts) is put on the clipboard as a PNG, ready to paste anywhere.
 * Nothing is kept in the library. The frame is the area tool's dashed box; it stays on the page the drag began on.
 * A middle click that does not move does nothing (the browser's own scrolling by the middle button is held back).
 */
const MOVE_PX = 4;

export function middleDragCopies(scroller: HTMLElement, pdf: () => PDFDocumentProxy | null): () => void {
  let start: { page: HTMLElement; from: [number, number]; id: number; x: number; y: number } | null = null;
  let frame: HTMLDivElement | null = null;
  let to: [number, number] = [0, 0];

  const box = (): Box => {
    const [a, b] = [clampPoint(start!.from), clampPoint(to)];
    return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
  };
  const draw = () => {
    if (!start) return;
    if (!frame) {
      frame = document.createElement("div");
      frame.className = "pb-clip-frame";
      start.page.append(frame);
    }
    const [x0, y0, x1, y1] = box();
    Object.assign(frame.style, { left: `${x0 * 100}%`, top: `${y0 * 100}%`, width: `${(x1 - x0) * 100}%`, height: `${(y1 - y0) * 100}%` });
  };
  const finish = () => {
    if (start && scroller.hasPointerCapture(start.id)) scroller.releasePointerCapture(start.id);
    frame?.remove();
    frame = null;
    start = null;
  };

  const down = (event: PointerEvent) => {
    if (event.button !== 1) return;
    event.preventDefault();
    const page = (event.target as HTMLElement).closest<HTMLElement>(".page[data-page-number]");
    if (!page) return;
    start = { page, from: toPage(page, event.clientX, event.clientY), id: event.pointerId, x: event.clientX, y: event.clientY };
    to = start.from;
    scroller.setPointerCapture(event.pointerId);
  };
  const move = (event: PointerEvent) => {
    if (!start || event.pointerId !== start.id) return;
    if ((event.buttons & 4) === 0) return finish();
    if (!frame && Math.hypot(event.clientX - start.x, event.clientY - start.y) < MOVE_PX) return;
    to = toPage(start.page, event.clientX, event.clientY);
    draw();
  };
  const up = (event: PointerEvent) => {
    if (!start || event.button !== 1) return;
    const drawn = Boolean(frame);
    const area = box();
    const page = Number(start.page.dataset.pageNumber);
    finish();
    const doc = pdf();
    if (!drawn || !doc || area[2] - area[0] < 0.005 || area[3] - area[1] < 0.003) return;
    void copy(doc, page, area);
  };
  /* The middle button's own actions (autoscroll, opening a link) are not wanted over the pages. */
  const hold = (event: MouseEvent) => {
    if (event.button === 1) event.preventDefault();
  };

  scroller.addEventListener("pointerdown", down);
  scroller.addEventListener("pointermove", move);
  scroller.addEventListener("pointerup", up);
  scroller.addEventListener("pointercancel", finish);
  scroller.addEventListener("mousedown", hold);
  scroller.addEventListener("auxclick", hold);
  return () => {
    finish();
    scroller.removeEventListener("pointerdown", down);
    scroller.removeEventListener("pointermove", move);
    scroller.removeEventListener("pointerup", up);
    scroller.removeEventListener("pointercancel", finish);
    scroller.removeEventListener("mousedown", hold);
    scroller.removeEventListener("auxclick", hold);
  };
}

/* The clipboard is given a promise of the picture at once (so it is written within the press that asked for it), and the picture follows. */
async function copy(pdf: PDFDocumentProxy, page: number, area: Box): Promise<void> {
  const picture = shotOf(pdf, page, area).then(async (url) => {
    if (!url) throw new Error("no picture");
    return (await fetch(url)).blob();
  });
  try {
    await navigator.clipboard.write([new ClipboardItem({ "image/png": picture })]);
    toast("Picture copied");
  } catch {
    try {
      const blob = await picture;
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      toast("Picture copied");
    } catch {
      toast("The picture could not be copied", "danger");
    }
  }
}
