import { useRef, useState } from "react";
import type { Anchor, Note } from "../api";
import { fill } from "../notes/colors";
import { areaBox, type Box } from "./geometry";
import { dragged, EDGES, handleAt } from "./TextMark";

const MIN_W = 0.02;
const MIN_H = 0.012;
const pct = (value: number) => `${value * 100}%`;
const round = (value: number) => Math.round(value * 100000) / 100000;

/** The frame's line: the note's colour brought towards the ink, so a pale marker (yellow) still reads on the sheet. */
export function frameLine(color: string, dark: boolean): string {
  return dark ? `color-mix(in oklab, ${color} 80%, white)` : `color-mix(in oklab, ${color} 62%, black)`;
}

export function frameStyle(color: string, dark: boolean, strong: boolean): React.CSSProperties {
  return { outline: `${strong ? 2 : 1.5}px dashed ${frameLine(color, dark)}`, background: fill(color, strong ? 0.1 : 0.05), borderRadius: 2 };
}

/**
 * An area note on the page (an area the reader framed, or the strip around a pinned comment): a dashed frame. Selected,
 * it carries eight handles, one on each corner and each side: dragging one changes the box; with the plain cursor,
 * dragging inside the frame moves it. The page under an unselected frame stays selectable.
 */
export function AreaMark({ note, selected, dark, movable, onReshape }: {
  note: Note;
  selected: boolean;
  dark: boolean;
  movable: boolean;
  onReshape: (note: Note, anchor: Anchor) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; y: number; w: number; h: number; box: Box; edge: string } | null>(null);
  const [live, setLive] = useState<Box | null>(null);
  const kept = areaBox(note);
  if (!kept) return null;
  const box = live ?? kept;

  const down = (event: React.PointerEvent<HTMLDivElement>) => {
    const edge = (event.target as HTMLElement).dataset.edge ?? (movable ? "move" : null);
    if (event.button !== 0 || !root.current || !edge) return;
    event.preventDefault();
    event.stopPropagation();
    const page = root.current.parentElement!.getBoundingClientRect();
    start.current = { x: event.clientX, y: event.clientY, w: page.width, h: page.height, box: kept, edge };
    (event.target as HTMLElement).setPointerCapture(event.pointerId);
  };
  const move = (event: React.PointerEvent) => {
    const from = start.current;
    if (!from) return;
    setLive(dragged(from.box, from.edge, (event.clientX - from.x) / from.w, (event.clientY - from.y) / from.h, MIN_W, MIN_H));
  };
  const up = () => {
    start.current = null;
    if (live) {
      const point = note.kind === "note" ? { point: [round((live[0] + live[2]) / 2), round((live[1] + live[3]) / 2)] } : {};
      onReshape(note, { ...note.anchor, ...point, box: live });
    }
    setLive(null);
  };

  return (
    <div
      ref={root}
      className="absolute"
      onPointerDown={selected ? down : undefined}
      onPointerMove={selected ? move : undefined}
      onPointerUp={selected ? up : undefined}
      onPointerCancel={selected ? up : undefined}
      style={{
        left: pct(box[0]),
        top: pct(box[1]),
        width: pct(box[2] - box[0]),
        height: pct(box[3] - box[1]),
        ...frameStyle(note.color, dark, selected),
        pointerEvents: selected && movable ? "auto" : "none",
        cursor: selected && movable ? "move" : undefined,
        touchAction: selected ? "none" : undefined,
        zIndex: selected ? 2 : undefined,
      }}
    >
      {selected
        ? EDGES.map((edge) => (
            <span
              key={edge}
              data-edge={edge}
              className="absolute size-[10px] -translate-x-1/2 -translate-y-1/2 rounded-[2px] border-[1.5px] bg-[var(--color-canvas)]"
              style={{ left: handleAt[edge].left, top: handleAt[edge].top, borderColor: frameLine(note.color, dark), cursor: handleAt[edge].cursor, pointerEvents: "auto" }}
            />
          ))
        : null}
    </div>
  );
}
