import type { Anchor, Note } from "../api";
import { fill } from "../notes/colors";
import { AreaMark } from "./AreaMark";
import { areaBox } from "./geometry";
import { TextMark } from "./TextMark";

const pct = (value: number) => `${value * 100}%`;

function boxStyle(box: number[]) {
  return { left: pct(box[0]), top: pct(box[1]), width: pct(box[2] - box[0]), height: pct(box[3] - box[1]) };
}

/** Marks that sit under the page's text, so the words above them stay selectable. */
export function UnderMarks({ notes, selected, dark }: { notes: Note[]; selected: string | null; dark: boolean }) {
  return (
    <>
      {notes.map((note) => {
        const on = note.id === selected;
        if (note.kind === "highlight") {
          return note.anchor.rects?.map((rect, k) => (
            <div
              key={`${note.id}:${k}`}
              className="absolute rounded-[1.5px] transition-shadow"
              style={{
                ...boxStyle(rect),
                background: fill(note.color, dark ? 0.34 : 0.5),
                mixBlendMode: dark ? "screen" : "multiply",
                boxShadow: on ? `0 0 0 1.5px ${note.color}` : undefined,
              }}
            />
          ));
        }
        if (note.kind === "underline") {
          return note.anchor.rects?.map((rect, k) => (
            <div
              key={`${note.id}:${k}`}
              className="absolute"
              style={{
                left: pct(rect[0]),
                width: pct(rect[2] - rect[0]),
                top: `calc(${pct(rect[3])} - 1.5px)`,
                height: on ? 3.5 : 2,
                background: note.color,
                borderRadius: 2,
              }}
            />
          ));
        }
        return null;
      })}
    </>
  );
}

/** Marks drawn over everything: pen strokes, words written on the page, and the dashed frames of areas and pinned comments. `movable`: the plain cursor is chosen, so a selected frame can be dragged by its inside. */
export function OverMarks({ notes, selected, aspect, dark, movable, onReshape }: {
  notes: Note[];
  selected: string | null;
  aspect: number;
  dark: boolean;
  movable: boolean;
  onReshape: (note: Note, anchor: Anchor) => void;
}) {
  return (
    <>
      <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox={`0 0 1 ${aspect}`} preserveAspectRatio="none">
        {notes
          .filter((note) => note.kind === "ink")
          .map((note) => (
            <g key={note.id} stroke={note.color} fill="none" strokeLinecap="round" strokeLinejoin="round" opacity={0.92}>
              {note.anchor.paths?.map((path, k) => (
                <polyline
                  key={k}
                  points={path.map(([x, y]) => `${x},${y * aspect}`).join(" ")}
                  strokeWidth={(note.anchor.width ?? 0.003) * (note.id === selected ? 1.6 : 1)}
                />
              ))}
            </g>
          ))}
      </svg>
      {notes
        .filter((note) => note.kind === "text" && note.anchor.box)
        .map((note) => (
          <TextMark key={note.id} note={note} selected={note.id === selected} onReshape={onReshape} />
        ))}
      {notes
        .filter((note) => areaBox(note))
        .map((note) => (
          <AreaMark key={note.id} note={note} selected={note.id === selected} dark={dark} movable={movable} onReshape={onReshape} />
        ))}
    </>
  );
}
