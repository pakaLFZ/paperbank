import { memo, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Anchor, Note } from "../api";
import { Composer } from "./Composer";
import { frameStyle } from "./AreaMark";
import { areaBox, boxOf, clampPoint, noteBounds, toPage, type Box, type Point } from "./geometry";
import { OverMarks, UnderMarks } from "./Marks";
import type { Pen } from "./pen";
import { leastHeight, openText, textUnder, type TextDraft } from "./textDraft";
import { textSizeKey, textSizeStep } from "./TextMark";
import type { Tool } from "./Toolbar";

/* The eraser's cursor: an empty circle whose centre is the pointer's tip, drawn dark over a white halo so it shows on light and dark pages. */
const ERASER_CURSOR = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='20' height='20'%3E%3Ccircle cx='10' cy='10' r='8' fill='none' stroke='white' stroke-width='3'/%3E%3Ccircle cx='10' cy='10' r='8' fill='none' stroke='%23222' stroke-width='1.2'/%3E%3C/svg%3E") 10 10, cell`;

/* The pen's pointer: the system's own arrow, as the user asked. */
const PEN_CURSOR = "default";

export type Host = { under: HTMLElement; over: HTMLElement };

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
  /** The writing ended; `height` is what the words took, as a fraction of the page. */
  onTextDone: (draft: TextDraft, height: number) => void;
  onComposed: (note: Note, text: string | null) => void;
  onReshape: (note: Note, anchor: Anchor) => void;
}) {
  const surface = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ from: Point; to: Point } | null>(null);
  const [erasing, setErasing] = useState(false);
  const drawing = tool === "pen" || tool === "eraser" || tool === "region" || tool === "text" || tool === "note";
  const pageEl = () => host.over.parentElement as HTMLElement;
  const writing = useRef<HTMLTextAreaElement>(null);
  const edited = textDraft?.note ?? null;

  /* A box already there opens with the caret after its words, and stays as tall as they need while they change. */
  useLayoutEffect(() => {
    const area = writing.current;
    if (area && edited) area.setSelectionRange(area.value.length, area.value.length);
  }, [edited]);
  useLayoutEffect(() => {
    const area = writing.current;
    if (!area || !edited) return;
    area.style.height = "0";
    area.style.height = pct(area.scrollHeight / pageEl().getBoundingClientRect().height);
  });

  /** Where a box of words shows on the page. */
  const shown = (note: Note): Box | null => {
    const mark = host.over.querySelector(`[data-words="${CSS.escape(note.id)}"]`);
    if (!mark) return null;
    const at = mark.getBoundingClientRect();
    return [...toPage(pageEl(), at.left, at.top), ...toPage(pageEl(), at.right, at.bottom)];
  };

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
      const under = textUnder(notes, point, shown);
      onText(under ? openText(under, textSize) : { page, point, text: "", size: textSize });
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
          {marksShown ? <OverMarks notes={edited ? notes.filter((note) => note.id !== edited.id) : notes} selected={selected} aspect={aspect} dark={dark} movable={tool === "cursor"} onReshape={onReshape} /> : null}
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
              key={edited?.id ?? "new"}
              ref={writing}
              autoFocus
              value={textDraft.text}
              onChange={(event) => onText({ ...textDraft, text: event.target.value })}
              onBlur={(event) => onTextDone(textDraft, event.target.getBoundingClientRect().height / pageEl().getBoundingClientRect().height)}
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
              rows={edited ? 1 : 2}
              className="absolute resize-none rounded-[3px] bg-transparent font-medium leading-[1.25] outline outline-1 outline-dashed"
              style={{
                left: pct(textDraft.point[0]),
                top: pct(textDraft.point[1]),
                width: pct(edited?.anchor.box ? edited.anchor.box[2] - edited.anchor.box[0] : Math.min(0.34, 0.98 - textDraft.point[0])),
                minHeight: edited ? pct(leastHeight(edited, textDraft.size)) : undefined,
                overflow: edited ? "hidden" : undefined,
                color: edited?.color ?? color,
                outlineColor: edited?.color ?? color,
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
