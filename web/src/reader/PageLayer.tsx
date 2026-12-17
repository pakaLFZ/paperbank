import { memo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Anchor, Note } from "../api";
import { fill } from "../notes/colors";
import { Composer } from "./Composer";
import { boxOf, clampPoint, noteBounds, toPage, type Box, type Point } from "./geometry";
import { OverMarks, UnderMarks } from "./Marks";
import { TEXT_SIZE, textSizeKey, textSizeStep } from "./TextMark";
import type { Tool } from "./Toolbar";

export type Host = { under: HTMLElement; over: HTMLElement };
export type TextDraft = { page: number; point: Point; text: string; size: number };

const pct = (v: number) => `${v * 100}%`;

/** Everything paperbank draws on one page: the marks, the stroke or box being drawn, and any open comment box. */
export const PageLayer = memo(function PageLayer({ page, host, notes, marksShown, selected, dark, tool, color, aspect, ink, composer, textDraft, onPick, onStroke, onErase, onRegion, onPin, onText, onTextDone, onComposed, onReshape }: {
  page: number;
  host: Host;
  notes: Note[];
  marksShown: boolean;
  selected: string | null;
  dark: boolean;
  tool: Tool;
  color: string;
  aspect: number;
  ink: number[][][] | null;
  composer: Note | null;
  textDraft: TextDraft | null;
  onPick: (note: Note) => void;
  onStroke: (page: number, path: number[][]) => void;
  onErase: (page: number, point: Point, aspect: number) => void;
  onRegion: (page: number, box: Box) => void;
  onPin: (page: number, point: Point) => void;
  onText: (draft: TextDraft) => void;
  onTextDone: (draft: TextDraft) => void;
  onComposed: (note: Note, text: string | null) => void;
  onReshape: (note: Note, anchor: Anchor) => void;
}) {
  const surface = useRef<HTMLDivElement>(null);
  const liveLine = useRef<SVGPolylineElement>(null);
  const stroke = useRef<number[][] | null>(null);
  const [drag, setDrag] = useState<{ from: Point; to: Point } | null>(null);
  const [erasing, setErasing] = useState(false);
  const drawing = tool === "pen" || tool === "eraser" || tool === "region" || tool === "text" || tool === "note";
  const pageEl = () => host.over.parentElement as HTMLElement;

  /* The stroke being drawn lives outside React: each pointer sample goes straight into the polyline, so the line follows the pen with no render in between. */
  const drawLive = () => liveLine.current?.setAttribute("points", (stroke.current ?? []).map(([x, y]) => `${x},${y * aspect}`).join(" "));
  const finishStroke = () => {
    const path = stroke.current;
    if (!path) return;
    stroke.current = null;
    if (path.length > 1) onStroke(page, path);
    drawLive();
  };

  const down = (event: React.PointerEvent) => {
    if (event.button !== 0) return;
    const point = clampPoint(toPage(pageEl(), event.clientX, event.clientY));
    if (tool === "pen" || tool === "region" || tool === "eraser") {
      event.preventDefault();
      window.getSelection()?.removeAllRanges();
    }
    if (tool === "pen") {
      surface.current?.setPointerCapture(event.pointerId);
      stroke.current = [point];
      drawLive();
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
    const path = stroke.current;
    if (path) {
      const page = pageEl();
      const samples = event.nativeEvent.getCoalescedEvents?.() ?? [];
      for (const sample of samples.length ? samples : [event.nativeEvent]) {
        const point = clampPoint(toPage(page, sample.clientX, sample.clientY));
        const last = path[path.length - 1];
        if (Math.hypot(point[0] - last[0], (point[1] - last[1]) * aspect) > 0.0008) path.push(point);
      }
      drawLive();
      return;
    }
    if (!drag && !erasing) return;
    const point = clampPoint(toPage(pageEl(), event.clientX, event.clientY));
    if (erasing) onErase(page, point, aspect);
    if (drag) setDrag({ ...drag, to: point });
  };
  const up = (event: React.PointerEvent) => {
    const point = clampPoint(toPage(pageEl(), event.clientX, event.clientY));
    if (erasing) {
      setErasing(false);
    } else if (stroke.current) {
      finishStroke();
    } else if (drag) {
      const box = boxOf(drag.from, point);
      setDrag(null);
      if (box[2] - box[0] > 0.01 && box[3] - box[1] > 0.006) onRegion(page, box);
    } else if (tool === "note") {
      onPin(page, point);
    } else if (tool === "text") {
      onText({ page, point, text: "", size: TEXT_SIZE });
    }
  };

  const composerBox = composer ? noteBounds(composer.anchor) : null;
  const composerBelow = composerBox ? composerBox[3] < 0.72 : true;

  return (
    <>
      {marksShown ? createPortal(<UnderMarks notes={notes} selected={selected} dark={dark} />, host.under) : null}
      {createPortal(
        <>
          {marksShown ? <OverMarks notes={notes} selected={selected} aspect={aspect} onPick={onPick} onReshape={onReshape} /> : null}
          {ink ? (
            <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox={`0 0 1 ${aspect}`} preserveAspectRatio="none">
              {ink.map((path, k) => (
                <polyline key={k} points={path.map(([x, y]) => `${x},${y * aspect}`).join(" ")} stroke={color} strokeWidth={0.003} opacity={0.92} fill="none" strokeLinecap="round" strokeLinejoin="round" />
              ))}
            </svg>
          ) : null}
          {drawing ? (
            <div
              ref={surface}
              className="pb-surface absolute inset-0 touch-none select-none"
              style={{ pointerEvents: "auto", cursor: tool === "text" ? "text" : tool === "eraser" ? "cell" : "crosshair" }}
              onPointerDown={down}
              onPointerMove={move}
              onPointerUp={up}
              onPointerCancel={finishStroke}
              onLostPointerCapture={finishStroke}
            >
              {tool === "pen" ? (
                <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox={`0 0 1 ${aspect}`} preserveAspectRatio="none">
                  <polyline ref={liveLine} points="" stroke={color} strokeWidth={0.003} opacity={0.92} fill="none" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              ) : null}
              {drag ? (
                <div
                  className="pointer-events-none absolute rounded-[3px]"
                  style={{
                    left: pct(Math.min(drag.from[0], drag.to[0])),
                    top: pct(Math.min(drag.from[1], drag.to[1])),
                    width: pct(Math.abs(drag.to[0] - drag.from[0])),
                    height: pct(Math.abs(drag.to[1] - drag.from[1])),
                    boxShadow: `0 0 0 1.5px ${color}`,
                    background: fill(color, 0.1),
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
