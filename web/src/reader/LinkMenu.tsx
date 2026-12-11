import type { PDFDocumentProxy } from "pdfjs-dist";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { readHref } from "../nav";
import { isInternal, linkAt } from "./links";
import { resolveTarget } from "./peek";

type Open = { x: number; y: number; link: HTMLAnchorElement };
const WIDTH = 180;

/** A right click on a PDF link opens a menu to follow it or copy it; a left click on a link acts on the page under it. */
export function useLinkMenu(container: React.RefObject<HTMLDivElement | null>, pdf: PDFDocumentProxy | null, paper: string): ReactNode {
  const [open, setOpen] = useState<Open | null>(null);
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const onContext = (event: MouseEvent) => {
      const link = linkAt(event.target, event.clientX, event.clientY);
      if (!link) return setOpen(null);
      event.preventDefault();
      setOpen({ x: Math.min(event.clientX, window.innerWidth - WIDTH - 8), y: Math.min(event.clientY, window.innerHeight - 90), link });
    };
    element.addEventListener("contextmenu", onContext);
    return () => element.removeEventListener("contextmenu", onContext);
  }, [container]);

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(null);
    const press = (event: PointerEvent) => {
      if (!menu.current?.contains(event.target as Node)) close();
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("pointerdown", press, true);
    window.addEventListener("keydown", key);
    window.addEventListener("blur", close);
    container.current?.addEventListener("scroll", close, { passive: true });
    const scroller = container.current;
    return () => {
      window.removeEventListener("pointerdown", press, true);
      window.removeEventListener("keydown", key);
      window.removeEventListener("blur", close);
      scroller?.removeEventListener("scroll", close);
    };
  }, [open, container]);

  if (!open) return null;
  const href = open.link.getAttribute("href") ?? "";

  const follow = () => {
    setOpen(null);
    open.link.click();
  };
  const copy = async () => {
    setOpen(null);
    if (!isInternal(open.link)) return navigator.clipboard.writeText(open.link.href);
    const target = pdf ? await resolveTarget(pdf, href) : null;
    await navigator.clipboard.writeText(new URL(readHref(paper, target?.page ?? null), window.location.origin).href);
  };

  const item = "h-8 rounded-[var(--radius-control)] px-2.5 text-left text-[13px] hover:bg-[var(--color-hover)]";
  return (
    <div
      ref={menu}
      role="menu"
      onContextMenu={(event) => event.preventDefault()}
      className="glass fixed z-50 flex flex-col rounded-[var(--radius-menu)] p-1 animate-[rise_120ms_var(--ease)]"
      style={{ left: open.x, top: open.y, width: WIDTH }}
    >
      <button type="button" role="menuitem" autoFocus onClick={follow} className={item}>
        Open link
      </button>
      {href ? (
        <button type="button" role="menuitem" onClick={() => void copy()} className={item}>
          Copy link
        </button>
      ) : null}
    </div>
  );
}
