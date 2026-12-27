import { useRef, useState } from "react";
import type { Anchor, Note } from "../api";
import type { Box } from "./geometry";

export const TEXT_SIZE = 0.014;
const MIN_SIZE = 0.006;
const MAX_SIZE = 0.08;
const SIZE_STEP = 1.12;
const MIN_W = 0.03;
const MIN_H = 0.008;
export const EDGES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"] as const;

const pct = (value: number) => `${value * 100}%`;
const round = (value: number) => Math.round(value * 100000) / 100000;
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** Ctrl+] or Ctrl+Shift+> is +1, Ctrl+[ or Ctrl+Shift+< is -1 (Cmd on a Mac); any other key is 0. */
export function textSizeKey(event: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; code: string }): number {
  if (!event.ctrlKey && !event.metaKey) return 0;
  if (event.code === "BracketRight" || (event.shiftKey && event.code === "Period")) return 1;
  if (event.code === "BracketLeft" || (event.shiftKey && event.code === "Comma")) return -1;
  return 0;
}

/** The font size one step up or down, as a fraction of the page height. */
export function textSizeStep(size: number | undefined, step: number): number {
  return round(clamp((size ?? TEXT_SIZE) * SIZE_STEP ** step, MIN_SIZE, MAX_SIZE));
}

/** A text note's anchor at a new font size: the box keeps its width and its height follows the words. */
export function resizedText(anchor: Anchor, step: number): Anchor {
  const size = textSizeStep(anchor.size, step);
  const box = anchor.box as Box;
  const height = (box[3] - box[1]) * (size / (anchor.size ?? TEXT_SIZE));
  return { ...anchor, size, box: [box[0], box[1], box[2], round(Math.min(1, box[1] + height))] };
}

/** A box after one of its handles (or, for "move", the whole box) was dragged by dx, dy (page fractions); it stays on the page and never smaller than minW by minH. */
export function dragged(start: Box, edge: string, dx: number, dy: number, minW = MIN_W, minH = MIN_H): Box {
  let [x0, y0, x1, y1] = start;
  if (edge === "move") {
    const sx = clamp(dx, -x0, 1 - x1);
    const sy = clamp(dy, -y0, 1 - y1);
    return [x0 + sx, y0 + sy, x1 + sx, y1 + sy].map(round) as Box;
  }
  if (edge.includes("w")) x0 = clamp(x0 + dx, 0, x1 - minW);
  if (edge.includes("e")) x1 = clamp(x1 + dx, x0 + minW, 1);
  if (edge.includes("n")) y0 = clamp(y0 + dy, 0, y1 - minH);
  if (edge.includes("s")) y1 = clamp(y1 + dy, y0 + minH, 1);
  return [x0, y0, x1, y1].map(round) as Box;
}

export const handleAt: Record<(typeof EDGES)[number], { left: string; top: string; cursor: string }> = {
  nw: { left: "0%", top: "0%", cursor: "nwse-resize" },
  n: { left: "50%", top: "0%", cursor: "ns-resize" },
  ne: { left: "100%", top: "0%", cursor: "nesw-resize" },
  e: { left: "100%", top: "50%", cursor: "ew-resize" },
  se: { left: "100%", top: "100%", cursor: "nwse-resize" },
  s: { left: "50%", top: "100%", cursor: "ns-resize" },
  sw: { left: "0%", top: "100%", cursor: "nesw-resize" },
  w: { left: "0%", top: "50%", cursor: "ew-resize" },
};

/** Words written on the page. Selected, they sit in a frame: drag inside it to move them, drag a handle to change the box's width and height. */
export function TextMark({ note, selected, onReshape }: { note: Note; selected: boolean; onReshape: (note: Note, anchor: Anchor) => void }) {
  const root = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; y: number; w: number; h: number; box: Box; edge: string } | null>(null);
  const [live, setLive] = useState<Box | null>(null);
  const box = live ?? (note.anchor.box as Box);

  const down = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !root.current) return;
    event.preventDefault();
    event.stopPropagation();
    const page = root.current.parentElement!.getBoundingClientRect();
    const shown = root.current.getBoundingClientRect();
    const rendered: Box = [
      (shown.left - page.left) / page.width,
      (shown.top - page.top) / page.height,
      (shown.right - page.left) / page.width,
      (shown.bottom - page.top) / page.height,
    ];
    const edge = (event.target as HTMLElement).dataset.edge ?? "move";
    start.current = { x: event.clientX, y: event.clientY, w: page.width, h: page.height, box: edge === "move" ? (note.anchor.box as Box) : rendered, edge };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const move = (event: React.PointerEvent) => {
    const from = start.current;
    if (!from) return;
    setLive(dragged(from.box, from.edge, (event.clientX - from.x) / from.w, (event.clientY - from.y) / from.h));
  };
  const up = () => {
    start.current = null;
    if (live) onReshape(note, { ...note.anchor, box: live });
    setLive(null);
  };

  return (
    <div
      ref={root}
      data-words={note.id}
      className="absolute whitespace-pre-wrap break-words leading-[1.25]"
      onPointerDown={selected ? down : undefined}
      onPointerMove={selected ? move : undefined}
      onPointerUp={selected ? up : undefined}
      onPointerCancel={selected ? up : undefined}
      style={{
        left: pct(box[0]),
        top: pct(box[1]),
        width: pct(box[2] - box[0]),
        minHeight: pct(box[3] - box[1]),
        color: note.color,
        fontSize: `${(note.anchor.size ?? TEXT_SIZE) * 100}cqh`,
        fontFamily: "var(--font-sans)",
        fontWeight: 500,
        pointerEvents: selected ? "auto" : undefined,
        cursor: selected ? "move" : undefined,
        touchAction: selected ? "none" : undefined,
        outline: selected ? `1px solid ${note.color}` : undefined,
        outlineOffset: 2,
        borderRadius: 2,
      }}
    >
      {note.body}
      {selected
        ? EDGES.map((edge) => (
            <span
              key={edge}
              data-edge={edge}
              className="absolute size-[9px] -translate-x-1/2 -translate-y-1/2 rounded-[2px] border bg-[var(--color-canvas)]"
              style={{ left: `calc(${handleAt[edge].left} + ${edge.includes("e") ? 2 : edge.includes("w") ? -2 : 0}px)`, top: `calc(${handleAt[edge].top} + ${edge.includes("s") ? 2 : edge.startsWith("n") ? -2 : 0}px)`, borderColor: note.color, cursor: handleAt[edge].cursor }}
            />
          ))
        : null}
    </div>
  );
}
