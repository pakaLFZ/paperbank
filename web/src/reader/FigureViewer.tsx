import { X } from "lucide-react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { useEffect, useRef, useState } from "react";
import { IconButton } from "../ui/controls";
import { figurePicture, type FigureRef, type Picture } from "./figures";

export type Shown = { ref: FigureRef; page: number };

/** How much sharper than the screen the enlarged figure is drawn, so it can be zoomed that far and stay sharp. */
const SHARP = 3;
const MOST = 8;

/**
 * A figure over the whole window (spec/reader/links.md): drawn as large as the window allows with its caption under
 * it. The wheel or a pinch zooms about the pointer, a drag moves it, a double click puts it back; Esc, the close button
 * or a click outside the figure closes it. Nothing animates.
 */
export function FigureViewer({ pdf, shown, onClose }: { pdf: PDFDocumentProxy; shown: Shown; onClose: () => void }) {
  const [picture, setPicture] = useState<Picture | null>(null);
  const [view, setView] = useState({ scale: 1, x: 0, y: 0 });
  const image = useRef<HTMLImageElement>(null);
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);

  useEffect(() => {
    let live = true;
    figurePicture(pdf, shown.ref, shown.page, window.innerWidth * 0.9, window.innerHeight * 0.78, SHARP).then((found) => live && setPicture(found));
    const key = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => {
      live = false;
      window.removeEventListener("keydown", key);
    };
  }, [pdf, shown, onClose]);

  /* Zoom about the pointer: the point of the figure under it stays under it. */
  const wheel = (event: React.WheelEvent) => {
    const box = image.current?.offsetParent?.getBoundingClientRect();
    const element = image.current;
    if (!box || !element) return;
    const factor = Math.exp(-event.deltaY / (event.ctrlKey ? 100 : 300));
    setView((was) => {
      const scale = Math.min(Math.max(was.scale * factor, 1), MOST);
      const ox = box.left + element.offsetLeft;
      const oy = box.top + element.offsetTop;
      const qx = (event.clientX - ox - was.x) / was.scale;
      const qy = (event.clientY - oy - was.y) / was.scale;
      return scale === 1 ? { scale, x: 0, y: 0 } : { scale, x: event.clientX - ox - scale * qx, y: event.clientY - oy - scale * qy };
    });
  };
  const down = (event: React.PointerEvent) => {
    if (event.button !== 0) return;
    drag.current = { x: event.clientX, y: event.clientY, moved: false };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  };
  const move = (event: React.PointerEvent) => {
    const start = drag.current;
    if (!start) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (!start.moved && Math.hypot(dx, dy) < 3) return;
    start.moved = true;
    start.x = event.clientX;
    start.y = event.clientY;
    setView((was) => ({ ...was, x: was.x + dx, y: was.y + dy }));
  };
  const up = (event: React.PointerEvent) => {
    const start = drag.current;
    drag.current = null;
    if (start && !start.moved && event.target === event.currentTarget) onClose();
  };

  return (
    <div role="dialog" aria-label={`Figure ${shown.ref.n}${shown.ref.panel ?? ""}`} className="fixed inset-0 z-[70] flex flex-col bg-[#141414]" onWheel={wheel}>
      <div className="absolute right-3 top-3 z-10 text-white">
        <IconButton label="Close" onClick={onClose} className="text-white/80 hover:bg-white/10 hover:text-white">
          <X size={18} strokeWidth={1.8} />
        </IconButton>
      </div>
      <div className="relative flex min-h-0 flex-1 cursor-grab items-center justify-center overflow-hidden active:cursor-grabbing" onPointerDown={down} onPointerMove={move} onPointerUp={up} onDoubleClick={() => setView({ scale: 1, x: 0, y: 0 })}>
        {picture ? (
          <img
            ref={image}
            src={picture.url}
            alt={`Figure ${shown.ref.n}`}
            draggable={false}
            className="pointer-events-none select-none bg-white"
            style={{ width: picture.width, height: picture.height, transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`, transformOrigin: "0 0" }}
          />
        ) : (
          <p className="text-[13px] text-white/70">Drawing the figure…</p>
        )}
      </div>
      {picture?.caption ? <p className="mx-auto max-h-[18vh] w-full max-w-[900px] shrink-0 overflow-y-auto px-6 pb-5 pt-3 text-[13px] leading-relaxed text-white/85">{picture.caption}</p> : null}
    </div>
  );
}
