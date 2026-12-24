import { tuning } from "../../settings/registry";

/** What turned the wheel: a mouse, notch by notch; two fingers sliding on a trackpad; or two fingers pinching. */
export type WheelKind = "notch" | "slide" | "pinch";

/* Events closer together than this are one movement, and stay what its first event was: a fast slide can pass for notches later on. */
const SAME_MS = 200;
/* What one notch is in the old wheelDelta, in every engine; a trackpad gives other amounts. */
const NOTCH = 120;

type Wheel = Pick<WheelEvent, "deltaX" | "deltaY" | "deltaMode" | "ctrlKey" | "metaKey" | "timeStamp"> & { wheelDeltaY?: number };

/** True for a mouse's wheel: whole lines, or whole notches straight up or down. */
function isNotch(event: Wheel): boolean {
  if (event.deltaMode !== 0) return true;
  if (event.deltaX !== 0) return false;
  const old = Math.abs(event.wheelDeltaY ?? 0);
  return old >= NOTCH && old % NOTCH === 0 && Math.abs(event.deltaY) >= 40;
}

/** Tells apart what a run of wheel events comes from; Chromium sends a pinch as Ctrl + wheel, so with a true notch it is the key. */
export function wheelReader(): (event: Wheel) => WheelKind {
  let last = -Infinity;
  let mouse = false;
  return (event) => {
    if (event.timeStamp - last > SAME_MS) mouse = isNotch(event);
    last = event.timeStamp;
    if (mouse) return "notch";
    return event.ctrlKey || event.metaKey ? "pinch" : "slide";
  };
}

/** How much a wheel event zooms by. A wheel spun fast sends several notches in one event: at most two count, so it never leaps. */
export function zoomFactor(kind: "notch" | "pinch", event: Wheel): number {
  if (kind === "pinch") return Math.exp(-Math.max(-60, Math.min(60, event.deltaY)) / tuning.links.pinchPixelsPerE);
  const notches = event.wheelDeltaY ? Math.abs(event.wheelDeltaY) / NOTCH : 1;
  return Math.exp(-Math.sign(event.deltaY) * Math.min(2, Math.max(0.25, notches)) * tuning.links.notchStep);
}
