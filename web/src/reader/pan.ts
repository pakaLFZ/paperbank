import { tuning } from "../settings/registry";
import { straightener, straightPans } from "./straightPans";

/*
 * Dragging with the right mouse button moves the page, whatever tool is chosen, on Windows and on macOS. A right click
 * that does not move (less than 4 px) is a right click: the link menu opens on release. The system's own context menu
 * event is held back over the pages and given again on release, because macOS raises it on press, Windows on release.
 * Words selected before the drag stay selected through it: a right press may select the word under it (macOS does), so
 * the selection is noted at the press and put back as the drag begins.
 */

function typing(target: EventTarget | null): boolean {
  return Boolean((target as HTMLElement | null)?.closest?.("input, textarea, [contenteditable=true], .cm-editor"));
}

/* Laid over the whole window while the page is dragged. The pointer is then a closed hand without the scroller's own cursor changing, which would restyle every word of every drawn page at the start of each drag, and nothing under the pointer is hit-tested as it moves. */
function dragCover(): HTMLElement {
  const cover = document.createElement("div");
  cover.style.cssText = "position:fixed;inset:0;z-index:2147483647;cursor:grabbing;display:none";
  cover.addEventListener("contextmenu", (event) => event.preventDefault());
  document.body.append(cover);
  return cover;
}

/** Let the right button drag `scroller`; returns the undo. */
export function rightDragPans(scroller: HTMLElement): () => void {
  let start: { x: number; y: number; left: number; top: number; id: number; target: EventTarget | null; chosen: Range | null; straighten: ReturnType<typeof straightener> | null } | null = null;
  let moved = false;
  let replaying = false;
  const cover = dragCover();

  const down = (event: PointerEvent) => {
    if (event.button !== 2 || typing(event.target)) return;
    const selection = window.getSelection();
    const chosen = selection && selection.rangeCount && !selection.isCollapsed ? selection.getRangeAt(0).cloneRange() : null;
    start = { x: event.clientX, y: event.clientY, left: scroller.scrollLeft, top: scroller.scrollTop, id: event.pointerId, target: event.target, chosen, straighten: straightPans() ? straightener() : null };
    moved = false;
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", finish);
  };
  const move = (event: PointerEvent) => {
    if (!start || event.pointerId !== start.id) return;
    if ((event.buttons & 2) === 0) return finish();
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (!moved && Math.hypot(dx, dy) < tuning.pan.movePx) return;
    if (!moved) {
      moved = true;
      cover.style.display = "block";
      cover.setPointerCapture(event.pointerId);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      if (start.chosen) selection?.addRange(start.chosen);
    }
    event.preventDefault();
    const [across, down] = start.straighten?.(dx, dy, event.timeStamp) ?? [dx, dy];
    start.x = event.clientX;
    start.y = event.clientY;
    start.left -= across;
    start.top -= down;
    scroller.scrollLeft = start.left;
    scroller.scrollTop = start.top;
  };
  const finish = () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", finish);
    if (start && cover.hasPointerCapture(start.id)) cover.releasePointerCapture(start.id);
    cover.style.display = "none";
    start = null;
  };
  const up = (event: PointerEvent) => {
    if (!start || event.button !== 2) return;
    const was = start;
    const dragged = moved;
    finish();
    if (dragged || !was.target) return;
    replaying = true;
    was.target.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: event.clientX, clientY: event.clientY, button: 2 }));
    replaying = false;
  };
  /* Held before any other listener on the pages (capture), so the link menu hears only the one given on release. */
  const context = (event: MouseEvent) => {
    if (replaying || typing(event.target)) return;
    event.preventDefault();
    event.stopPropagation();
  };

  scroller.addEventListener("pointerdown", down);
  scroller.addEventListener("contextmenu", context, true);
  return () => {
    finish();
    scroller.removeEventListener("pointerdown", down);
    scroller.removeEventListener("contextmenu", context, true);
    cover.remove();
  };
}

/* WebKit (the macOS app, Safari) scrolls a trackpad gesture along one axis only unless the fingers move well off it: its scrolling thread takes the deltas through the system's predominant-axis filter, while the wheel events the page hears keep what the fingers did. */
const LOCKS_AXIS = navigator.vendor.startsWith("Apple");

/** A page wider than `scroller` is moved by the page itself from each wheel event: where the engine locks a trackpad scroll to one axis, so two fingers move it in any direction, and in every engine while pans are kept straight (straightPans.ts), so a pan's lean is let through by the reader's own rule. `onPan` hears each move. Returns the undo. A page no wider than the view is left to the engine; so is, outside the locking engines, a wheel with no sideways part. */
export function twoFingersPan(scroller: HTMLElement, onPan: () => void): () => void {
  let x = 0;
  let y = 0;
  const straighten = straightener();
  const wheel = (event: WheelEvent) => {
    const straight = straightPans();
    if (!LOCKS_AXIS && !straight) return;
    if (event.ctrlKey || event.metaKey || !event.cancelable || event.deltaMode !== WheelEvent.DOM_DELTA_PIXEL || typing(event.target)) return;
    if (scroller.scrollWidth <= scroller.clientWidth) return;
    const [dx, dy] = straight ? straighten(event.deltaX, event.deltaY, event.timeStamp) : [event.deltaX, event.deltaY];
    if (!LOCKS_AXIS && !event.deltaX) return;
    event.preventDefault();
    x += dx;
    y += dy;
    const across = Math.trunc(x);
    const down = Math.trunc(y);
    x -= across;
    y -= down;
    onPan();
    scroller.scrollBy(across, down);
  };
  scroller.addEventListener("wheel", wheel, { passive: false });
  return () => scroller.removeEventListener("wheel", wheel);
}
