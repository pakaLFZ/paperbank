import clsx from "clsx";
import { MessageSquare } from "lucide-react";
import type { Note } from "../api";
import { fill } from "../notes/colors";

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
        if (note.kind === "region" && note.anchor.box) {
          return (
            <div
              key={note.id}
              className="absolute rounded-[3px]"
              style={{
                ...boxStyle(note.anchor.box),
                boxShadow: `0 0 0 ${on ? 2.5 : 1.5}px ${note.color}`,
                background: fill(note.color, on ? 0.12 : 0.06),
              }}
            />
          );
        }
        return null;
      })}
    </>
  );
}

/** Marks drawn over everything: pen strokes, words written on the page, and pinned comments. */
export function OverMarks({ notes, selected, aspect, onPick }: {
  notes: Note[];
  selected: string | null;
  aspect: number;
  onPick: (note: Note) => void;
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
          <div
            key={note.id}
            className={clsx("absolute whitespace-pre-wrap break-words leading-[1.25]", note.id === selected && "rounded-[2px] outline outline-1 outline-offset-2")}
            style={{
              ...boxStyle(note.anchor.box!),
              height: "auto",
              color: note.color,
              outlineColor: note.color,
              fontSize: `${(note.anchor.size ?? 0.014) * 100}cqh`,
              fontFamily: "var(--font-sans)",
              fontWeight: 500,
            }}
          >
            {note.body}
          </div>
        ))}
      {notes
        .filter((note) => note.kind === "note" && note.anchor.point)
        .map((note) => (
          <button
            key={note.id}
            type="button"
            aria-label="Open comment"
            onClick={(event) => {
              event.stopPropagation();
              onPick(note);
            }}
            className="pointer-events-auto absolute flex size-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full text-[#111] shadow-[var(--card-lift)] transition-transform hover:scale-110"
            style={{
              left: pct(note.anchor.point![0]),
              top: pct(note.anchor.point![1]),
              background: note.color,
              boxShadow: note.id === selected ? "0 0 0 2px #fff, 0 0 0 3.5px #111" : undefined,
            }}
          >
            <MessageSquare size={12} strokeWidth={2} />
          </button>
        ))}
    </>
  );
}
