import { Check, Copy, MessageSquareText, Underline } from "lucide-react";
import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { ColorDots } from "../notes/ColorDots";
import { useColors } from "../notes/colors";
import { IconButton } from "../ui/controls";

/* The bar stands above the first selected line, or below the last one while the first is this near the view's top. */
const HEADROOM = 90;

/** Over selected words: mark them in a colour, underline them, comment on them, or copy them with their reference. The bar is laid in the scroller's own content, at the words, so it moves with them as the page scrolls, with no script in between; `follow` is given the function that puts it back at the words when they move another way (a zoom gesture's picture). */
export function SelectionBar({ words, scroller, follow, onMark, onComment, onCopy }: {
  words: { div: HTMLElement; rects: number[][] };
  scroller: HTMLElement;
  follow: RefObject<(() => void) | null>;
  onMark: (kind: "highlight" | "underline", color: string) => void;
  onComment: (color: string) => void;
  onCopy: () => Promise<void>;
}) {
  const { color, swatches, choose } = useColors();
  const [copied, setCopied] = useState(false);
  const bar = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    let at = { x: 0, top: 0, bottom: 0 };
    let below: boolean | null = null;
    const show = (moved: boolean) => {
      const element = bar.current;
      if (!element) return;
      const next = at.top - scroller.scrollTop < HEADROOM;
      if (!moved && next === below) return;
      below = next;
      element.style.left = `${at.x}px`;
      element.style.top = `${below ? at.bottom : at.top}px`;
      element.style.transform = `translate(-50%, ${below ? "10px" : "calc(-100% - 10px)"})`;
    };
    const place = () => {
      const view = scroller.getBoundingClientRect();
      const page = words.div.getBoundingClientRect();
      const first = words.rects[0];
      const last = words.rects[words.rects.length - 1];
      const left = page.left - view.left + scroller.scrollLeft;
      const top = page.top - view.top + scroller.scrollTop;
      at = { x: left + ((first[0] + last[2]) / 2) * page.width, top: top + first[1] * page.height, bottom: top + last[3] * page.height };
      show(true);
    };
    const scrolled = () => show(false);
    place();
    follow.current = place;
    const resized = new ResizeObserver(place);
    resized.observe(words.div);
    resized.observe(scroller);
    scroller.addEventListener("scroll", scrolled, { passive: true });
    return () => {
      follow.current = null;
      resized.disconnect();
      scroller.removeEventListener("scroll", scrolled);
    };
  }, [words, scroller, follow]);

  return createPortal(
    <div
      ref={bar}
      role="toolbar"
      aria-label="Selection"
      onMouseDown={(event) => event.preventDefault()}
      className="glass absolute z-[25] flex items-center gap-0.5 rounded-[var(--radius-menu)] p-1 animate-[rise_160ms_var(--ease)]"
    >
      <ColorDots
        swatches={swatches.slice(0, 5)}
        value={color}
        size={16}
        picker={false}
        onPick={(next) => {
          choose(next);
          onMark("highlight", next);
        }}
      />
      <span className="mx-1 h-5 w-px bg-[var(--color-line)]" aria-hidden />
      <IconButton label="Underline" keys="U" onClick={() => onMark("underline", color)}>
        <Underline size={15} strokeWidth={1.7} />
      </IconButton>
      <IconButton label="Comment" keys="C" onClick={() => onComment(color)}>
        <MessageSquareText size={15} strokeWidth={1.7} />
      </IconButton>
      <IconButton
        label={copied ? "Copied" : "Copy with reference"}
        onClick={() =>
          void onCopy().then(() => {
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1100);
          })
        }
      >
        {copied ? <Check size={15} strokeWidth={1.8} /> : <Copy size={15} strokeWidth={1.6} />}
      </IconButton>
    </div>,
    scroller,
  );
}
