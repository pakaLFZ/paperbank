/*
 * Dragging with the right mouse button moves the page, whatever tool is chosen, on Windows and on macOS. A right click
 * that does not move (less than 4 px) is a right click: the link menu opens on release. The system's own context menu
 * event is held back over the pages and given again on release, because macOS raises it on press, Windows on release.
 */
const MOVE_PX = 4;

function typing(target: EventTarget | null): boolean {
  return Boolean((target as HTMLElement | null)?.closest?.("input, textarea, [contenteditable=true], .cm-editor"));
}

/** Let the right button drag `scroller`; returns the undo. */
export function rightDragPans(scroller: HTMLElement): () => void {
  let start: { x: number; y: number; left: number; top: number; id: number; target: EventTarget | null } | null = null;
  let moved = false;
  let replaying = false;

  const down = (event: PointerEvent) => {
    if (event.button !== 2 || typing(event.target)) return;
    start = { x: event.clientX, y: event.clientY, left: scroller.scrollLeft, top: scroller.scrollTop, id: event.pointerId, target: event.target };
    moved = false;
  };
  const move = (event: PointerEvent) => {
    if (!start || event.pointerId !== start.id) return;
    if ((event.buttons & 2) === 0) return finish();
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (!moved && Math.hypot(dx, dy) < MOVE_PX) return;
    if (!moved) {
      moved = true;
      scroller.setPointerCapture(event.pointerId);
      scroller.style.cursor = "grabbing";
      window.getSelection()?.removeAllRanges();
    }
    event.preventDefault();
    scroller.scrollLeft = start.left - dx;
    scroller.scrollTop = start.top - dy;
  };
  const finish = () => {
    if (start && scroller.hasPointerCapture(start.id)) scroller.releasePointerCapture(start.id);
    scroller.style.cursor = "";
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
  scroller.addEventListener("pointermove", move);
  scroller.addEventListener("pointerup", up);
  scroller.addEventListener("pointercancel", finish);
  scroller.addEventListener("contextmenu", context, true);
  return () => {
    scroller.removeEventListener("pointerdown", down);
    scroller.removeEventListener("pointermove", move);
    scroller.removeEventListener("pointerup", up);
    scroller.removeEventListener("pointercancel", finish);
    scroller.removeEventListener("contextmenu", context, true);
  };
}
