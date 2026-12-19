/*
 * Dragging with the right mouse button moves the page, whatever tool is chosen, on Windows and on macOS. A right click
 * that does not move (less than 4 px) is a right click: the link menu opens on release. The system's own context menu
 * event is held back over the pages and given again on release, because macOS raises it on press, Windows on release.
 */
const MOVE_PX = 4;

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
  let start: { x: number; y: number; left: number; top: number; id: number; target: EventTarget | null } | null = null;
  let moved = false;
  let replaying = false;
  const cover = dragCover();

  const down = (event: PointerEvent) => {
    if (event.button !== 2 || typing(event.target)) return;
    start = { x: event.clientX, y: event.clientY, left: scroller.scrollLeft, top: scroller.scrollTop, id: event.pointerId, target: event.target };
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
    if (!moved && Math.hypot(dx, dy) < MOVE_PX) return;
    if (!moved) {
      moved = true;
      cover.style.display = "block";
      cover.setPointerCapture(event.pointerId);
      window.getSelection()?.removeAllRanges();
    }
    event.preventDefault();
    scroller.scrollLeft = start.left - dx;
    scroller.scrollTop = start.top - dy;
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
