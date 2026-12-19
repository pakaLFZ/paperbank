import { memo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Anchor, Note } from "../api";
import { Composer } from "./Composer";
import { frameStyle } from "./AreaMark";
import { areaBox, boxOf, clampPoint, noteBounds, toPage, type Box, type Point } from "./geometry";
import { OverMarks, UnderMarks } from "./Marks";
import type { Pen } from "./pen";
import { textSizeKey, textSizeStep } from "./TextMark";
import type { Tool } from "./Toolbar";

/* The eraser's cursor: an empty circle whose centre is the pointer's tip, drawn dark over a white halo so it shows on light and dark pages. */
const ERASER_CURSOR = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='20' height='20'%3E%3Ccircle cx='10' cy='10' r='8' fill='none' stroke='white' stroke-width='3'/%3E%3Ccircle cx='10' cy='10' r='8' fill='none' stroke='%23222' stroke-width='1.2'/%3E%3C/svg%3E") 10 10, cell`;

/* The pen's pointer: Lucide's mouse-pointer-2 arrow, filled black with a white border (stroked under the fill), so it shows on light and dark pages and on any ink; its tip is the pen's tip (the hotspot). The system draws it, so it never lags the pointer. */
const PEN_CURSOR = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='20' height='20' viewBox='2 2 21 21'%3E%3Cpath d='M4.037 4.688a.495.495 0 0 1 .651-.651l16 6.5a.5.5 0 0 1-.063.947l-6.124 1.58a2 2 0 0 0-1.438 1.435l-1.579 6.126a.5.5 0 0 1-.947.063z' fill='%23000' stroke='white' stroke-width='1.6' stroke-linejoin='round' paint-order='stroke'/%3E%3C/svg%3E") 2 3, default`;

export type Host = { under: HTMLElement; over: HTMLElement };
export type TextDraft = { page: number; point: Point; text: string; size: number };

const pct = (v: number) => `${v * 100}%`;

/** Everything paperbank draws on one page: the marks, the stroke or box being drawn, and any open comment box. */
export const PageLayer = memo(function PageLayer({ page, host, notes, marksShown, selected, dark, tool, color, aspect, pen, glow, composer, textDraft, textSize, onStroke, onErase, onRegion, onPin, onText, onTextDone, onComposed, onReshape }: {
  page: number;
  host: Host;
  notes: Note[];
  marksShown: boolean;
  selected: string | null;
  dark: boolean;
  tool: Tool;
  color: string;
  aspect: number;
  pen: Pen;
  /** Words an invitation pointed at, lit up for a moment as a selection would be; `at` restarts the light. */
  glow: { rects: number[][]; at: number } | null;
  composer: Note | null;
  textDraft: TextDraft | null;
  /** The size a new box of words starts at (a fraction of the page's height). */
  textSize: number;
  onStroke: (page: number, path: number[][] | null) => void;
  onErase: (page: number, point: Point, aspect: number) => void;
  onRegion: (page: number, box: Box) => void;
  onPin: (page: number, point: Point) => void;
  onText: (draft: TextDraft) => void;
  onTextDone: (draft: TextDraft) => void;
  onComposed: (note: Note, text: string | null) => void;
  onReshape: (note: Note, anchor: Anchor) => void;
}) {
  const surface = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ from: Point; to: Point } | null>(null);
  const [erasing, setErasing] = useState(false);
  const drawing = tool === "pen" || tool === "eraser" || tool === "region" || tool === "text" || tool === "note";
  const pageEl = () => host.over.parentElement as HTMLElement;

  const down = (event: React.PointerEvent) => {
    if (event.button !== 0) return;
    const point = clampPoint(toPage(pageEl(), event.clientX, event.clientY));
    if (tool === "pen" || tool === "region" || tool === "eraser") {
      event.preventDefault();
      window.getSelection()?.removeAllRanges();
    }
    if (tool === "pen") {
      if (surface.current) pen.start(event.nativeEvent, surface.current, pageEl(), color, (path) => onStroke(page, path));
    } else if (tool === "region") {
      surface.current?.setPointerCapture(event.pointerId);
      setDrag({ from: point, to: point });
    } else if (tool === "eraser") {
      surface.current?.setPointerCapture(event.pointerId);
      setErasing(true);
      onErase(page, point, aspect);
    }
  };
  const move = (event: React.PointerEvent) => {
    if (!drag && !erasing) return;
    const point = clampPoint(toPage(pageEl(), event.clientX, event.clientY));
    if (erasing) onErase(page, point, aspect);
    if (drag) setDrag({ ...drag, to: point });
  };
  const up = (event: React.PointerEvent) => {
    const point = clampPoint(toPage(pageEl(), event.clientX, event.clientY));
    if (erasing) {
      setErasing(false);
    } else if (drag) {
      const box = boxOf(drag.from, point);
      setDrag(null);
      if (box[2] - box[0] > 0.01 && box[3] - box[1] > 0.006) onRegion(page, box);
    } else if (tool === "note") {
      onPin(page, point);
    } else if (tool === "text") {
      onText({ page, point, text: "", size: textSize });
    }
  };

  const composerBox = composer ? (areaBox(composer) ?? noteBounds(composer.anchor)) : null;
  const composerBelow = composerBox ? composerBox[3] < 0.72 : true;

  return (
    <>
      {marksShown ? createPortal(<UnderMarks notes={notes} selected={selected} dark={dark} />, host.under) : null}
      {glow
        ? createPortal(
            <>
              {glow.rects.map((rect, k) => (
                <div key={`${glow.at}:${k}`} className="pb-glow" style={{ left: pct(rect[0]), top: pct(rect[1]), width: pct(rect[2] - rect[0]), height: pct(rect[3] - rect[1]) }} />
              ))}
            </>,
            host.under,
          )
        : null}
      {createPortal(
        <>
          {marksShown ? <OverMarks notes={notes} selected={selected} aspect={aspect} dark={dark} movable={tool === "cursor"} onReshape={onReshape} /> : null}
          {drawing ? (
            <div
              ref={surface}
              className="pb-surface absolute inset-0 touch-none select-none"
              style={{ pointerEvents: "auto", cursor: tool === "text" ? "text" : tool === "eraser" ? ERASER_CURSOR : tool === "pen" ? PEN_CURSOR : "crosshair" }}
              onPointerDown={down}
              onPointerMove={move}
              onPointerUp={up}
            >
              {drag ? (
                <div
                  className="pointer-events-none absolute"
                  style={{
                    left: pct(Math.min(drag.from[0], drag.to[0])),
                    top: pct(Math.min(drag.from[1], drag.to[1])),
                    width: pct(Math.abs(drag.to[0] - drag.from[0])),
                    height: pct(Math.abs(drag.to[1] - drag.from[1])),
                    ...frameStyle(color, dark, true),
                  }}
                />
              ) : null}
            </div>
          ) : null}
          {textDraft ? (
            <textarea
              autoFocus
              value={textDraft.text}
              onChange={(event) => onText({ ...textDraft, text: event.target.value })}
              onBlur={() => onTextDone(textDraft)}
              onKeyDown={(event) => {
                const step = textSizeKey(event);
                if (step) {
                  event.preventDefault();
                  event.stopPropagation();
                  onText({ ...textDraft, size: textSizeStep(textDraft.size, step) });
                  return;
                }
                if (event.key === "Escape" || (event.key === "Enter" && (event.metaKey || event.ctrlKey))) (event.target as HTMLTextAreaElement).blur();
              }}
              onPointerDown={(event) => event.stopPropagation()}
              placeholder="Write"
              aria-label="Write on the page"
              rows={2}
              className="absolute resize-none rounded-[3px] bg-transparent font-medium leading-[1.25] outline outline-1 outline-dashed"
              style={{
                left: pct(textDraft.point[0]),
                top: pct(textDraft.point[1]),
                width: pct(Math.min(0.34, 0.98 - textDraft.point[0])),
                color,
                outlineColor: color,
                fontSize: `${textDraft.size * 100}cqh`,
                pointerEvents: "auto",
              }}
            />
          ) : null}
          {composer && composerBox ? (
            <div
              className="absolute z-10"
              style={{
                left: `clamp(0px, ${pct(composerBox[0])}, calc(100% - min(340px, 80vw)))`,
                top: composerBelow ? `calc(${pct(composerBox[3])} + 10px)` : undefined,
                bottom: composerBelow ? undefined : `calc(${pct(1 - composerBox[1])} + 10px)`,
              }}
            >
              <Composer initial={composer.body} onDone={(text) => onComposed(composer, text)} />
            </div>
          ) : null}
        </>,
        host.over,
      )}
    </>
  );
});
