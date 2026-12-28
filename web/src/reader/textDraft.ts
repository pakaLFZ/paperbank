import type { Anchor, Note } from "../api";
import type { Box, Point } from "./geometry";

/** Words being written on a page: a new box, or, with `note`, one already there. */
export type TextDraft = { page: number; point: Point; text: string; size: number; note?: Note };

/** What the reader's writing asks for: nothing, the box gone, or these changes to it. */
export type TextEdit = { kind: "none" } | { kind: "remove" } | { kind: "change"; changes: { body?: string; anchor?: Anchor } };

const round = (value: number) => Math.round(value * 100000) / 100000;

/** The box of words under a point, the last drawn first. `shown` gives the place a box takes on the page, which is taller than its anchor when its words need more lines. */
export function textUnder(notes: Note[], point: Point, shown: (note: Note) => Box | null): Note | null {
  for (let i = notes.length - 1; i >= 0; i--) {
    const note = notes[i];
    if (note.kind !== "text") continue;
    const box = shown(note);
    if (box && point[0] >= box[0] && point[0] <= box[2] && point[1] >= box[1] && point[1] <= box[3]) return note;
  }
  return null;
}

/** The draft that writes on in a box already there. */
export function openText(note: Note, size: number): TextDraft {
  const box = note.anchor.box as Box;
  return { page: note.page, point: [box[0], box[1]], text: note.body, size: note.anchor.size ?? size, note };
}

/** The least height of an edited box at the draft's size: its own, scaled with its words as the size steps scale it. */
export function leastHeight(note: Note, size: number): number {
  const box = note.anchor.box as Box;
  return (box[3] - box[1]) * (size / (note.anchor.size ?? size));
}

/** What to save when the writing in a box already there ends. `height` is what the words took, as a fraction of the page: the box keeps its place and width and grows to hold them. */
export function textEdit(note: Note, text: string, size: number, height: number): TextEdit {
  const body = text.trim();
  if (!body) return { kind: "remove" };
  const resized = size !== (note.anchor.size ?? size);
  const rewritten = body !== note.body.trim();
  if (!resized && !rewritten) return { kind: "none" };
  const box = note.anchor.box as Box;
  const bottom = round(Math.min(1, box[1] + Math.max(leastHeight(note, size), height)));
  const changes: { body?: string; anchor?: Anchor } = {};
  if (rewritten) changes.body = body;
  if (resized || bottom !== box[3]) changes.anchor = { ...note.anchor, size, box: [box[0], box[1], box[2], bottom] };
  return { kind: "change", changes };
}
