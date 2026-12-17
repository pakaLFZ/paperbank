import type { Anchor, Note } from "../api";

export type Box = [number, number, number, number];
export type Point = [number, number];

const round = (value: number) => Math.round(value * 100000) / 100000;

/** A point on a page as fractions of its width and height. */
export function toPage(page: HTMLElement, clientX: number, clientY: number): Point {
  const rect = page.getBoundingClientRect();
  return [round((clientX - rect.left) / rect.width), round((clientY - rect.top) / rect.height)];
}

export function clampPoint([x, y]: Point): Point {
  return [Math.min(1, Math.max(0, x)), Math.min(1, Math.max(0, y))];
}

export function boxOf(a: Point, b: Point): Box {
  return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
}

/** The text the reader selected, on the page it starts on: line boxes merged, as page fractions. */
export function readSelection(): { page: number; div: HTMLElement; rects: Box[]; quote: string } | null {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  const start = range.startContainer instanceof Element ? range.startContainer : range.startContainer.parentElement;
  const div = start?.closest<HTMLElement>(".page");
  if (!div || !start?.closest(".textLayer")) return null;
  const page = Number(div.dataset.pageNumber);
  const bounds = div.getBoundingClientRect();
  const pieces: Box[] = [];
  for (const rect of Array.from(range.getClientRects())) {
    if (rect.width < 1 || rect.height < 1 || rect.height > bounds.height * 0.08) continue;
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    if (cx < bounds.left || cx > bounds.right || cy < bounds.top || cy > bounds.bottom) continue;
    pieces.push([
      (rect.left - bounds.left) / bounds.width,
      (rect.top - bounds.top) / bounds.height,
      (rect.right - bounds.left) / bounds.width,
      (rect.bottom - bounds.top) / bounds.height,
    ]);
  }
  const rects = mergeLines(pieces);
  if (!rects.length) return null;
  const quote = selection
    .toString()
    .replace(/-\s*\n\s*/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return { page, div, rects, quote };
}

function mergeLines(pieces: Box[]): Box[] {
  pieces.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  const lines: Box[] = [];
  for (const piece of pieces) {
    const height = piece[3] - piece[1];
    const last = lines[lines.length - 1];
    if (last) {
      const lastHeight = last[3] - last[1];
      const sameLine = Math.abs((last[1] + last[3]) / 2 - (piece[1] + piece[3]) / 2) < Math.min(height, lastHeight) * 0.5;
      const touching = piece[0] <= last[2] + 0.012 && piece[2] >= last[0] - 0.012;
      if (sameLine && touching) {
        last[0] = Math.min(last[0], piece[0]);
        last[1] = Math.min(last[1], piece[1]);
        last[2] = Math.max(last[2], piece[2]);
        last[3] = Math.max(last[3], piece[3]);
        continue;
      }
    }
    lines.push([...piece] as Box);
  }
  return lines.map((box) => box.map(round) as Box);
}

/** The area a note covers, for its picture and for placing its comment box. */
export function noteBounds(anchor: Anchor): Box | null {
  if (anchor.box) return anchor.box as Box;
  if (anchor.rects?.length) {
    const r = anchor.rects;
    return [Math.min(...r.map((b) => b[0])), Math.min(...r.map((b) => b[1])), Math.max(...r.map((b) => b[2])), Math.max(...r.map((b) => b[3]))];
  }
  if (anchor.paths?.length) {
    const xs: number[] = [];
    const ys: number[] = [];
    for (const path of anchor.paths) {
      for (const [x, y] of path) {
        xs.push(x);
        ys.push(y);
      }
    }
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  }
  if (anchor.point) return [anchor.point[0], anchor.point[1], anchor.point[0], anchor.point[1]];
  return null;
}

function nearSegment([px, py]: Point, [ax, ay]: number[], [bx, by]: number[], aspect: number): number {
  const dx = bx - ax;
  const dy = (by - ay) * aspect;
  const length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * aspect * dy) / length)) : 0;
  const x = ax + t * dx - px;
  const y = (ay + (t * dy) / aspect - py) * aspect;
  return Math.sqrt(x * x + y * y);
}

/** Which of a pen note's strokes passes under the point, or -1. */
export function hitPath(note: Note, point: Point, aspect: number): number {
  const paths = note.anchor.paths ?? [];
  for (let i = paths.length - 1; i >= 0; i--) {
    const path = paths[i];
    for (let k = 1; k < path.length; k++) {
      if (nearSegment(point, path[k - 1], path[k], aspect) < 0.008) return i;
    }
  }
  return -1;
}

/** The note under a click, topmost (last drawn) first. `aspect` is the page's height over its width. */
export function hitNote(notes: Note[], point: Point, aspect: number): Note | null {
  const pad = 0.004;
  for (let i = notes.length - 1; i >= 0; i--) {
    const note = notes[i];
    const a = note.anchor;
    const inside = (b: number[]) => point[0] >= b[0] - pad && point[0] <= b[2] + pad && point[1] >= b[1] - pad && point[1] <= b[3] + pad;
    if (a.rects?.some(inside)) return note;
    if (a.box && (note.kind === "text" || note.kind === "region") && inside(a.box)) return note;
    if (a.point && Math.hypot(point[0] - a.point[0], (point[1] - a.point[1]) * aspect) < 0.02) return note;
    if (a.paths) {
      for (const path of a.paths) {
        for (let k = 1; k < path.length; k++) {
          if (nearSegment(point, path[k - 1], path[k], aspect) < 0.008) return note;
        }
      }
    }
  }
  return null;
}

/** A picture of part of the page as drawn now, with any pen strokes on top: kept with region, ink and pin notes. The PNG is encoded off the page's thread, so taking it holds up no frame. */
export async function shotOf(div: HTMLElement, box: Box, ink?: { paths: number[][][]; width: number; color: string }): Promise<string | null> {
  const canvas = div.querySelector<HTMLCanvasElement>(".canvasWrapper canvas");
  if (!canvas) return null;
  const pad = 0.012;
  const [x0, y0, x1, y1] = [Math.max(0, box[0] - pad), Math.max(0, box[1] - pad), Math.min(1, box[2] + pad), Math.min(1, box[3] + pad)];
  const sx = x0 * canvas.width;
  const sy = y0 * canvas.height;
  const sw = Math.max(8, (x1 - x0) * canvas.width);
  const sh = Math.max(8, (y1 - y0) * canvas.height);
  const scale = Math.min(1, 1400 / sw);
  const out = document.createElement("canvas");
  out.width = Math.round(sw * scale);
  out.height = Math.round(sh * scale);
  const ctx = out.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(canvas, sx, sy, sw, sh, 0, 0, out.width, out.height);
  if (ink) {
    ctx.strokeStyle = ink.color;
    ctx.lineWidth = ink.width * canvas.width * scale;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const path of ink.paths) {
      ctx.beginPath();
      path.forEach(([x, y], k) => {
        const px = (x * canvas.width - sx) * scale;
        const py = (y * canvas.height - sy) * scale;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
    }
  }
  return new Promise((resolve) => {
    out.toBlob((blob) => {
      if (!blob) return resolve(null);
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    }, "image/png");
  });
}
