import { tuning } from "../settings/registry";
import { clampPoint, type Point } from "./geometry";
import { steadier } from "./penSteady";

/*
 * The line under the pen, a fast stroke near a line across or down the page held a little nearer it (penSteady.ts). It is drawn on one canvas that covers the window, segment by segment, straight from the pointer's raw samples: no React render, no layout, and nothing else on the page is painted again while the pen moves. The canvas asks the browser for its low-latency path (desynchronized), and the pointer's samples are taken as they arrive (pointerrawupdate) where the browser offers that, instead of once a frame.
 */

export type Pen = {
  /** Take over the pointer that just went down on `surface` and draw until it lifts. `done` gets the stroke in fractions of the page, or null when the pen did not move; the line stays on screen until `done` returns. */
  start: (event: PointerEvent, surface: HTMLElement, page: HTMLElement, color: string, done: (path: number[][] | null) => void) => void;
  isDown: () => boolean;
  /** Resolves at once when the pen is up, else when it lifts: work that can wait is put behind it. */
  whenUp: () => Promise<void>;
};

export function createPen(canvasOf: () => HTMLCanvasElement | null, onDown: () => void): Pen {
  let down = false;
  let waiting: (() => void)[] = [];

  const start: Pen["start"] = (event, surface, page, color, done) => {
    const canvas = canvasOf();
    if (!canvas || down) return;
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const ctx = canvas.getContext("2d", { desynchronized: true });
    if (!ctx) return;
    canvas.style.opacity = String(tuning.pen.opacity);
    let box = page.getBoundingClientRect();
    const path: Point[] = [];
    const pointer = event.pointerId;
    const stop = new AbortController();
    const steady = steadier(() => tuning.pen);

    const style = () => {
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.strokeStyle = color;
      ctx.lineWidth = tuning.pen.width * box.width;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
    };
    const segment = (from: Point, to: Point) => {
      ctx.beginPath();
      ctx.moveTo(box.left + from[0] * box.width, box.top + from[1] * box.height);
      ctx.lineTo(box.left + to[0] * box.width, box.top + to[1] * box.height);
      ctx.stroke();
    };
    const wipe = () => {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    };
    const add = (sample: PointerEvent) => {
      const [x, y] = steady(sample.clientX - box.left, sample.clientY - box.top, sample.timeStamp);
      const point = clampPoint([x / box.width, y / box.height]);
      point[0] = Math.round(point[0] * 100000) / 100000;
      point[1] = Math.round(point[1] * 100000) / 100000;
      const last = path[path.length - 1];
      if (last && Math.hypot(point[0] - last[0], ((point[1] - last[1]) * box.height) / box.width) <= tuning.pen.step) return;
      if (last) segment(last, point);
      path.push(point);
    };
    const move = (moved: PointerEvent) => {
      if (moved.pointerId !== pointer) return;
      const samples = moved.getCoalescedEvents?.() ?? [];
      if (samples.length) for (const sample of samples) add(sample);
      else add(moved);
    };
    /* The page moved under the pen (a wheel scroll in mid-stroke): the line is drawn again where the page now is. */
    const moved = () => {
      box = page.getBoundingClientRect();
      wipe();
      style();
      for (let k = 1; k < path.length; k++) segment(path[k - 1], path[k]);
    };
    const end = (ended: PointerEvent) => {
      if (ended.pointerId !== pointer || !down) return;
      if (ended.type === "pointerup") move(ended);
      stop.abort();
      down = false;
      done(path.length > 1 ? path : null);
      wipe();
      const resolve = waiting;
      waiting = [];
      for (const each of resolve) each();
    };

    down = true;
    onDown();
    style();
    add(event);
    surface.setPointerCapture(pointer);
    const options = { signal: stop.signal };
    surface.addEventListener("onpointerrawupdate" in surface ? "pointerrawupdate" : "pointermove", move as EventListener, options);
    surface.addEventListener("pointerup", end, options);
    surface.addEventListener("pointercancel", end, options);
    surface.addEventListener("lostpointercapture", end, options);
    window.addEventListener("scroll", moved, { signal: stop.signal, capture: true, passive: true });
  };

  return {
    start,
    isDown: () => down,
    whenUp: () => (down ? new Promise((resolve) => waiting.push(resolve)) : Promise.resolve()),
  };
}
