import type { ReadAheadViewer } from "./viewer";
import { tuning } from "../settings/registry";
import { centreZoomOut } from "./zoomPrefs";

/* A zoom gesture scales the pages already drawn as one picture: a CSS transform of the page column, done on the GPU, so nothing is laid out or drawn meanwhile, and pdf.js is held from drawing until the scale is handed to it. The column carries a transform that moves nothing at all times (styles.css), so the first step of a gesture only changes it: gaining a transform would lay the whole column out again, a frame of 30 to 80 ms at the start of every stroke. A step sets where the picture is going, at any scale, not a whole per cent; the picture glides there, covering in each frame the part of the way left that the glide's time constant gives, so a wheel notch or a key is a movement and not a jump, and steps that come every frame are followed closely. A pinch is shown as it is, in the next frame (its own constant, `pinchGlideMs`, is 0). Once the gesture has paused and the picture has arrived, pdf.js takes the new scale once, and the view is scrolled so the point of the page under the pointer stays where the picture showed it; it draws the pages sharp a little later, unless the zoom has gone on by then, so a zoom made in several strokes is not held up by drawing between them. A pinch is handed over `pinchRestMs` after the fingers lift, unless they pinch again by then, and drawn at once: the hand-over stops the page for a frame or several, so it is kept out of a run of pinches. The waits and constants are in settings/registry.ts (tuning.zoom). With "Centre pages when zoomed out" on (Settings, the default) a page narrower than the view is centred, as pdf.js lays it out. With it off, it is not centred: it stays where the gesture left it (the column is shifted by `left`, as far as scrolling cannot do it), so the spot the eye is on never jumps. Fitting the page again takes the shift off (useViewer's `fit`). */
const FRAME_MS = 1000 / 60;

export type GestureZoom = {
  /** Scale by `factor` about the point (x, y) on screen: the picture glides there, as a wheel step does or, with `pinch`, as two pinching fingers do. */
  step: (factor: number, x: number, y: number, pinch?: boolean) => void;
  /** While gripped (two fingers are pinching) the scale is not handed to pdf.js, however long the fingers rest; let go, it is handed over as soon as the picture stands at it. */
  grip: (gripped: boolean) => void;
  /** Hand the scale the gesture was going to to pdf.js now. */
  settle: () => void;
  stop: () => void;
};

/** `onPicture` hears where the picture stands at every painted step (a point p of the scroller's content is drawn at scale * p + (x, y)), and null when the pages stand unscaled again, so what floats beside the pages can follow in the same frame. */
export function gestureZoom(viewer: ReadAheadViewer, onScale: (scale: number) => void, onPicture?: (picture: { scale: number; x: number; y: number } | null) => void): GestureZoom {
  const container = viewer.container;
  const column = viewer.viewer as HTMLElement;
  let scale = 1;
  let goal = 1;
  let tx = 0;
  let ty = 0;
  let pages: { left: number; width: number } | null = null;
  let origin: [number, number] = [0, 0];
  let pointer: [number, number] = [0, 0];
  let timer: number | undefined;
  let drawing: number | undefined;
  let frame = 0;
  let painted = 0;
  let glideMs = 0;
  let pinching = false;
  let gripped = false;
  let rested = false;
  let centre = true;
  /* A shrinking picture would shorten what the scroller can scroll, and the browser would then move the view under the gesture, a frame after each step. A corner held where the pages ended keeps the scroll range as it was until the gesture is handed over. */
  const corner = document.createElement("div");
  corner.style.cssText = "position:absolute;width:1px;height:1px;visibility:hidden;pointer-events:none";

  const paint = () => {
    const still = scale === 1 && tx === 0 && ty === 0;
    column.style.transform = still ? "" : `translate(${tx}px, ${ty}px) scale(${scale})`;
    onPicture?.(still ? null : { scale, x: origin[0] + tx - scale * origin[0], y: origin[1] + ty - scale * origin[1] });
  };

  /* The picture scaled to `next` about the pointer. */
  const scaleTo = (next: number) => {
    if (!pages) return;
    const [x, y] = pointer;
    const f = next / scale;
    const box = container.getBoundingClientRect();
    const left = box.left + origin[0] - container.scrollLeft;
    const top = box.top + origin[1] - container.scrollTop;
    tx = x - left + f * (tx - (x - left));
    ty = Math.min(container.scrollTop, y - top + f * (ty - (y - top)));
    scale = next;
    if (centre && scale * pages.width <= container.clientWidth) tx = box.left + container.clientWidth / 2 - left - scale * (pages.left + pages.width / 2);
  };

  const glide = (now: number) => {
    frame = 0;
    const passed = painted ? Math.min(now - painted, 3 * FRAME_MS) : FRAME_MS;
    const left = Math.log(goal / scale);
    const move = glideMs > 0 ? Math.sign(left) * Math.min(Math.abs(left), Math.max(Math.abs(left) * (1 - Math.exp(-passed / glideMs)), tuning.zoom.creep)) : left;
    scaleTo(move === left ? goal : scale * Math.exp(move));
    paint();
    painted = now;
    if (scale !== goal) frame = requestAnimationFrame(glide);
    else if (rested) settle();
    else painted = 0;
  };

  const handOver = () => {
    const [x, y] = pointer;
    scaleTo(goal);
    paint();
    const held = nearestPage(column, x, y);
    const shown = held?.getBoundingClientRect();
    const target = viewer.currentScale * goal;
    const changed = Math.abs(goal - 1) > 1e-6;
    scale = 1;
    goal = 1;
    tx = 0;
    ty = 0;
    pages = null;
    column.style.transform = "";
    column.style.willChange = "";
    corner.remove();
    onPicture?.(null);
    if (!changed) return;
    viewer.currentScale = target;
    if (held && shown) keepPoint(held, shown, x, y);
    /* What floats beside the pages is told again once they stand at the new scale, scrolled into place: told only before, it stood for an instant where the old layout had the words. */
    onPicture?.(null);
  };

  /* Scroll so the point of the page `held` that the picture showed at (x, y) is there again. */
  const keepPoint = (held: HTMLElement, shown: DOMRect, x: number, y: number) => {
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

  const settle = () => {
    window.clearTimeout(timer);
    cancelAnimationFrame(frame);
    frame = 0;
    painted = 0;
    rested = false;
    if (!pages) return;
    handOver();
    if (pinching) viewer.hold("zoom", false);
    else drawing = window.setTimeout(() => viewer.hold("zoom", false), tuning.zoom.drawAfterMs);
  };

  /* The gesture has paused: the scale is handed over now, or when the picture arrives. */
  const rest = () => {
    if (frame) rested = true;
    else settle();
  };

  const wait = () => {
    window.clearTimeout(timer);
    rested = false;
    if (!gripped) timer = window.setTimeout(rest, tuning.zoom.settleMs);
  };

  const step = (factor: number, x: number, y: number, pinch = false) => {
    const base = viewer.currentScale;
    if (!base) return;
    if (!pages) {
      const box = container.getBoundingClientRect();
      const at = column.getBoundingClientRect();
      const first = column.querySelector<HTMLElement>(".page")?.closest<HTMLElement>(".spread") ?? column.querySelector<HTMLElement>(".page");
      const edge = first?.getBoundingClientRect();
      origin = [at.left - box.left + container.scrollLeft, at.top - box.top + container.scrollTop];
      pages = edge ? { left: edge.left - at.left, width: edge.width } : { left: 0, width: container.clientWidth };
      corner.style.left = `${container.scrollWidth - 1}px`;
      corner.style.top = `${container.scrollHeight - 1}px`;
      container.append(corner);
      column.style.transformOrigin = "0 0";
      column.style.willChange = "transform";
      window.clearTimeout(drawing);
      viewer.hold("zoom", true);
    }
    goal = Math.min(tuning.zoom.maxScale, Math.max(tuning.zoom.minScale, base * goal * factor)) / base;
    pointer = [x, y];
    pinching = pinch;
    glideMs = pinch ? tuning.zoom.pinchGlideMs : tuning.zoom.glideMs;
    centre = centreZoomOut();
    if (!frame) frame = requestAnimationFrame(glide);
    onScale(base * goal);
    wait();
  };

  return {
    step,
    grip: (next) => {
      gripped = next;
      window.clearTimeout(timer);
      if (!pages || gripped) return;
      if (tuning.zoom.pinchRestMs > 0) timer = window.setTimeout(rest, tuning.zoom.pinchRestMs);
      else rest();
    },
    settle,
    stop: () => {
      window.clearTimeout(timer);
      window.clearTimeout(drawing);
      cancelAnimationFrame(frame);
      column.style.transform = "";
      column.style.willChange = "";
      corner.remove();
      onPicture?.(null);
      viewer.hold("zoom", false);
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
