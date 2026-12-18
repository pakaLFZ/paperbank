import { forwardRef, useEffect, useImperativeHandle, useRef, type ReactNode } from "react";

const BAR = 8;
const EDGE = 4;
const MIN_THUMB = 40;
const FOOT = 12;

/**
 * A scrolling page with the reader's scrollbar (reader/pageChrome.ts): the native bar is hidden (`.pb-scroller`) and a
 * capsule thumb on a colourless track stands at the scroller's right edge, from `barTop` px below its top (clear of a
 * 40 px top row laid over it) to 12 px above its foot. Drag the thumb to scroll; press the track to jump there. The
 * thumb moves by a transform, written straight from the scroller's events, so a scroll renders nothing.
 */
export const Scroller = forwardRef<HTMLDivElement, { children: ReactNode; className?: string; barTop?: number }>(function Scroller(
  { children, className = "", barTop = 48 },
  ref,
) {
  const box = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const thumb = useRef<HTMLDivElement>(null);
  useImperativeHandle(ref, () => box.current as HTMLDivElement);

  useEffect(() => {
    const scroller = box.current;
    const bar = track.current;
    const knob = thumb.current;
    if (!scroller || !bar || !knob) return;
    let length = 0;
    let thumbLength = 0;
    let perPx = 1;
    let trackAt = "";
    let thumbAt = "";
    const slide = () => {
      const view = scroller.getBoundingClientRect();
      length = view.height - barTop - FOOT;
      const range = scroller.scrollHeight - scroller.clientHeight;
      const on = range > 1 && length > MIN_THUMB;
      const where = on ? `left:${view.right - BAR - EDGE}px;top:${view.top + barTop}px;width:${BAR}px;height:${length}px` : "display:none";
      if (where !== trackAt) bar.style.cssText = trackAt = where;
      if (!on) return;
      thumbLength = Math.max(MIN_THUMB, (length * scroller.clientHeight) / scroller.scrollHeight);
      perPx = range / (length - thumbLength);
      const at = Math.min(length - thumbLength, Math.max(0, scroller.scrollTop / perPx));
      const size = `width:${BAR}px;height:${thumbLength}px;transform:translateY(${at}px)`;
      if (size !== thumbAt) knob.style.cssText = thumbAt = size;
    };
    const press = (down: PointerEvent) => {
      down.preventDefault();
      if (down.target !== knob) {
        scroller.scrollTop = (down.clientY - bar.getBoundingClientRect().top - thumbLength / 2) * perPx;
        return;
      }
      const start = down.clientY;
      const from = scroller.scrollTop;
      const move = (event: PointerEvent) => {
        scroller.scrollTop = from + (event.clientY - start) * perPx;
      };
      const up = () => {
        knob.removeEventListener("pointermove", move);
        knob.removeEventListener("pointerup", up);
        knob.removeEventListener("pointercancel", up);
      };
      knob.setPointerCapture(down.pointerId);
      knob.addEventListener("pointermove", move);
      knob.addEventListener("pointerup", up);
      knob.addEventListener("pointercancel", up);
    };
    const resized = new ResizeObserver(slide);
    resized.observe(scroller);
    for (const child of scroller.children) resized.observe(child);
    const grown = new MutationObserver(slide);
    grown.observe(scroller, { childList: true, subtree: true });
    scroller.addEventListener("scroll", slide, { passive: true });
    bar.addEventListener("pointerdown", press);
    slide();
    return () => {
      resized.disconnect();
      grown.disconnect();
      scroller.removeEventListener("scroll", slide);
      bar.removeEventListener("pointerdown", press);
    };
  }, [barTop]);

  return (
    <div ref={box} className={`pb-scroller overflow-y-auto ${className}`}>
      {children}
      <div ref={track} className="pb-bar" data-chrome="page-scrollbar" style={{ display: "none" }}>
        <div ref={thumb} />
      </div>
    </div>
  );
});
