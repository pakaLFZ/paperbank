import { OPS, type PDFDocumentProxy, type PDFPageProxy } from "pdfjs-dist";

/*
 * A figure cut out of its page, for the strip a link or a mention of "Fig. 1a" shows (spec/reader/links.md): the
 * caption "Figure N" / "Fig. N" is found in the page's words, the figure is what stands above it in its column up to
 * the paragraph before it, and a panel letter, when the letters are words on the page, narrows it to that panel.
 * Boxes are in PDF units from the page's top-left corner.
 */

type Box = { x0: number; y0: number; x1: number; y1: number };
type TextLine = Box & { text: string; h: number };
type PageParts = { lines: TextLine[]; marks: Box[]; width: number; height: number };
export type FigureRef = { n: number; panel: string | null };

const MARGIN = 6;
const CAPTION = /^\s*(?:Extended\s+Data\s+)?(?:Figure|Fig\.?|Scheme)\s*(\d+)\b/i;
const PANEL = /^\(?([a-z])\)?$/i;
/* A caption's first word, as a text item may hold it alone ("Figure", then "2:"). */
const CAPTION_WORD = /^\s*(?:Extended\s+Data\s+)?(?:Figure|Fig\.?|Scheme)(?:\s|\d|$)/i;
const IMAGES = new Set([OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageMaskXObject, OPS.paintImageXObjectRepeat, OPS.paintSolidColorImageMask]);

const union = (a: Box, b: Box): Box => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) });
const across = (a: Box, b: Box, slack = 0) => a.x1 > b.x0 - slack && a.x0 < b.x1 + slack;

type Matrix = number[];
const times = (m: Matrix, t: Matrix): Matrix => [
  m[0] * t[0] + m[2] * t[1], m[1] * t[0] + m[3] * t[1], m[0] * t[2] + m[2] * t[3], m[1] * t[2] + m[3] * t[3],
  m[0] * t[4] + m[2] * t[5] + m[4], m[1] * t[4] + m[3] * t[5] + m[5],
];

function boxOf(m: Matrix, x0: number, y0: number, x1: number, y1: number, view: number[]): Box {
  const xs: number[] = [];
  const ys: number[] = [];
  for (const [x, y] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) {
    xs.push(m[0] * x + m[2] * y + m[4] - view[0]);
    ys.push(view[3] - (m[1] * x + m[3] * y + m[5]));
  }
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

/** The images and drawn shapes of a page, without the header and footer bands, long thin rules and a page-wide backdrop. */
async function marksOf(page: PDFPageProxy, width: number, height: number): Promise<Box[]> {
  const { fnArray, argsArray } = await page.getOperatorList();
  const view = page.view;
  const found: Box[] = [];
  const stack: Matrix[] = [];
  let ctm: Matrix = [1, 0, 0, 1, 0, 0];
  for (let i = 0; i < fnArray.length; i++) {
    const fn = fnArray[i];
    const args = argsArray[i] as unknown[];
    if (fn === OPS.save) stack.push(ctm);
    else if (fn === OPS.restore) ctm = stack.pop() ?? ctm;
    else if (fn === OPS.transform) ctm = times(ctm, args as number[]);
    else if (fn === OPS.paintFormXObjectBegin) {
      stack.push(ctm);
      if (Array.isArray(args[0])) ctm = times(ctm, args[0] as number[]);
    } else if (fn === OPS.paintFormXObjectEnd) ctm = stack.pop() ?? ctm;
    else if (fn === OPS.constructPath) {
      const minMax = args[2] as ArrayLike<number> | null;
      if (args[0] !== OPS.endPath && minMax && minMax[0] <= minMax[2]) found.push(boxOf(ctm, minMax[0], minMax[1], minMax[2], minMax[3], view));
    } else if (IMAGES.has(fn)) found.push(boxOf(ctm, 0, 0, 1, 1, view));
  }
  const band = 0.08 * height;
  return found.filter((r) => {
    const w = r.x1 - r.x0;
    const h = r.y1 - r.y0;
    return w * h > 4 && band < r.y1 && r.y0 < height - band && !(h < 3 && w > 0.6 * width) && !(w > 0.9 * width && h > 0.9 * height);
  });
}

/** The page's words as lines, a line split where a gap wider than its height parts two columns or a figure beside the text. */
async function linesOf(page: PDFPageProxy): Promise<TextLine[]> {
  const content = await page.getTextContent();
  const view = page.view;
  const items = [];
  for (const item of content.items) {
    if (!("str" in item) || !item.str.trim() || Math.abs(item.transform[1]) > 0.01) continue;
    const h = item.height || Math.hypot(item.transform[2], item.transform[3]);
    items.push({ x: item.transform[4] - view[0], base: view[3] - item.transform[5], w: item.width, h, text: item.str });
  }
  items.sort((a, b) => a.base - b.base || a.x - b.x);
  const rows: (typeof items)[] = [];
  for (const item of items) {
    const row = rows[rows.length - 1];
    if (row && Math.abs(row[0].base - item.base) <= 0.5 * Math.max(row[0].h, item.h, 1)) row.push(item);
    else rows.push([item]);
  }
  const out: TextLine[] = [];
  for (const row of rows) {
    row.sort((a, b) => a.x - b.x);
    let line: TextLine | null = null;
    for (const item of row) {
      const box = { x0: item.x, y0: item.base - item.h, x1: item.x + item.w, y1: item.base + 0.25 * item.h };
      const gap = item.x - (line?.x1 ?? 0);
      if (line && gap <= Math.max(item.h, line.h) && !(gap > 0.25 * item.h && CAPTION_WORD.test(item.text))) {
        line.text += item.x - line.x1 > 0.2 * item.h ? ` ${item.text}` : item.text;
        Object.assign(line, union(line, box), { h: Math.max(line.h, item.h) });
      } else {
        if (line) out.push(line);
        line = { ...box, text: item.text, h: item.h };
      }
    }
    if (line) out.push(line);
  }
  return out;
}

const parts = new WeakMap<PDFDocumentProxy, Map<number, Promise<PageParts>>>();

function pageParts(pdf: PDFDocumentProxy, number: number): Promise<PageParts> {
  let pages = parts.get(pdf);
  if (!pages) parts.set(pdf, (pages = new Map()));
  let found = pages.get(number);
  if (!found) {
    found = pdf.getPage(number).then(async (page) => {
      const width = page.view[2] - page.view[0];
      const height = page.view[3] - page.view[1];
      const [lines, marks] = await Promise.all([linesOf(page), marksOf(page, width, height)]);
      return { lines, marks, width, height };
    });
    pages.set(number, found);
  }
  return found;
}

/** The column a caption stands in: half the page on a two-column page when the caption keeps to one half, else the whole width. */
function columnOf(page: PageParts, cap: Box): Box {
  const middle = page.width / 2;
  const long = page.lines.filter((line) => line.x1 - line.x0 > 0.3 * page.width);
  const crossing = long.filter((line) => line.x0 < middle - 6 && line.x1 > middle + 6).length;
  const twoColumns = long.length > 0 && crossing <= 0.1 * long.length;
  if (twoColumns && cap.x1 <= middle + 6) return { x0: 0, y0: 0, x1: middle, y1: page.height };
  if (twoColumns && cap.x0 >= middle - 6) return { x0: middle, y0: 0, x1: page.width, y1: page.height };
  return { x0: 0, y0: 0, x1: page.width, y1: page.height };
}

/** A caption's words: its first line and the lines under it in its column, up to a gap wider than half a line, a line of another size, or 14 lines; hyphen breaks joined. */
function captionOf(page: PageParts, cap: TextLine, column: Box): string {
  const lines = [cap];
  for (const line of page.lines.filter((each) => each.y0 > cap.y0 + 1 && across(each, column, -2) && each.x0 >= cap.x0 - 4).sort((a, b) => a.y0 - b.y0)) {
    const otherSize = Math.abs(line.h - cap.h) > 0.15 * cap.h;
    if (line.y0 - lines[lines.length - 1].y1 > 0.5 * cap.h || otherSize || lines.length >= 14) break;
    lines.push(line);
  }
  return lines.map((line) => line.text).join("\n").replace(/(\p{L})-\n(\p{Ll})/gu, "$1$2").replace(/\s*\n\s*/g, " ").trim();
}

/** Figure N on this page: the marks above its caption in its column, up to the paragraph line before them, and its caption's words; null when no caption with drawings above it is here. */
function figureBox(page: PageParts, n: number): (Box & { caption: string }) | null {
  for (const cap of page.lines) {
    const label = CAPTION.exec(cap.text);
    if (!label || Number(label[1]) !== n) continue;
    const column = columnOf(page, cap);
    const width = column.x1 - column.x0;
    const marks = page.marks.filter((m) => m.y0 < cap.y0 - 2 && m.y1 <= cap.y0 + 0.6 * cap.h && across(m, column, -2));
    let top = 0.06 * page.height;
    const above = page.lines.filter((line) => line.y1 <= cap.y0 + 1 && line !== cap && across(line, column, -2)).sort((a, b) => b.y1 - a.y1);
    for (const line of above) {
      const inFigure = marks.some((m) => m.y0 < line.y0 - 1 && m.y1 > line.y1 - 1 && across(m, line));
      const paragraph = line.text.length > 40 && line.x1 - line.x0 > 0.6 * width && !inFigure;
      if (paragraph || CAPTION.test(line.text)) {
        top = line.y1;
        break;
      }
    }
    const inside = marks.filter((m) => m.y0 >= top - 2);
    if (!inside.some((m) => (m.x1 - m.x0) * (m.y1 - m.y0) > 0.004 * page.width * page.height)) continue;
    let box = inside.reduce(union);
    for (const line of above) if (line.y0 >= top - 1 && line.y1 <= cap.y0 + 1 && across(line, box, 4)) box = union(box, line);
    return { x0: Math.max(column.x0, box.x0 - MARGIN), y0: Math.max(top, box.y0 - MARGIN), x1: Math.min(column.x1, box.x1 + MARGIN), y1: Math.max(box.y1, Math.min(cap.y0 - 1, box.y1 + MARGIN)), caption: captionOf(page, cap, column) };
  }
  return null;
}

/** Panel `letter` of a figure, when the panel letters are words inside it: from its letter to the next letter right of it on its row and the next row's letters below it. */
function panelBox(page: PageParts, figure: Box, letter: string): Box | null {
  const labels = page.lines.filter((line) => PANEL.test(line.text.trim()) && line.x0 >= figure.x0 - 1 && line.x1 <= figure.x1 + 1 && line.y0 >= figure.y0 - 1 && line.y1 <= figure.y1 + 1);
  const wanted = letter.toLowerCase();
  const mine = labels.find((line) => PANEL.exec(line.text.trim())![1].toLowerCase() === wanted);
  if (!mine || labels.length < 2) return subcaptionBox(page, figure, wanted);
  const pad = 0.6 * mine.h;
  const box = { x0: Math.max(figure.x0, mine.x0 - pad), y0: Math.max(figure.y0, mine.y0 - pad), x1: figure.x1, y1: figure.y1 };
  for (const other of labels) {
    if (other === mine) continue;
    const sameRow = Math.abs(other.y0 - mine.y0) < 1.5 * mine.h;
    if (sameRow && other.x0 > mine.x1) box.x1 = Math.min(box.x1, other.x0 - pad);
    else if (other.y0 > mine.y1 + mine.h && other.x0 < box.x1 && other.x0 >= box.x0 - 2 * mine.h) box.y1 = Math.min(box.y1, other.y0 - pad);
  }
  return box.x1 - box.x0 > 20 && box.y1 - box.y0 > 20 ? box : null;
}

/** A figure's picture, its size in CSS pixels, its page, where on the page it starts (a share of the page's height), and its caption. */
export type Picture = { url: string; width: number; height: number; page: number; at: number; caption: string };
const SUBCAPTION = /^\(([a-z])\)\s+\S/i;

/** Panel `letter` of a figure whose panels are named by sub-captions under them ("(a) Entropy estimation"): the panel above its sub-caption, between its neighbours' middles, down to the sub-caption's last line. */
function subcaptionBox(page: PageParts, figure: Box, letter: string): Box | null {
  const inside = page.lines.filter((line) => line.y0 >= figure.y0 - 1 && line.y1 <= figure.y1 + 1 && across(line, figure));
  const subs = inside.filter((line) => SUBCAPTION.test(line.text));
  const mine = subs.find((line) => SUBCAPTION.exec(line.text)![1].toLowerCase() === letter);
  if (!mine || subs.length < 2) return null;
  const row = subs.filter((line) => Math.abs(line.y0 - mine.y0) < mine.h).sort((a, b) => a.x0 - b.x0);
  const index = row.indexOf(mine);
  const x0 = index > 0 ? (row[index - 1].x1 + mine.x0) / 2 : figure.x0;
  const x1 = index < row.length - 1 ? (mine.x1 + row[index + 1].x0) / 2 : figure.x1;
  let y1 = mine.y1;
  for (const line of inside.filter((each) => each.y0 > mine.y0 && each.x0 >= x0 - 1 && each.x1 <= x1 + 1).sort((a, b) => a.y0 - b.y0)) {
    if (line.y0 - y1 > 0.6 * line.h || SUBCAPTION.test(line.text)) break;
    y1 = line.y1;
  }
  const above = subs.filter((line) => line.y1 < mine.y0 - mine.h && across(line, { x0, y0: 0, x1, y1: 0 }));
  const y0 = above.length ? Math.max(...above.map((line) => line.y1)) + 2 : figure.y0;
  return { x0, y0, x1, y1: Math.min(figure.y1, y1 + 3) };
}

/** Where Figure N (and its panel, when it can be told apart) stands on page `number`, in PDF units from the page's top-left; null when it is not there. */
export async function figureClip(pdf: PDFDocumentProxy, ref: FigureRef, number: number): Promise<{ clip: Box; figure: Box; caption: string } | null> {
  const page = await pageParts(pdf, number);
  const figure = figureBox(page, ref.n);
  if (!figure) return null;
  return { clip: (ref.panel && panelBox(page, figure, ref.panel)) || figure, figure, caption: figure.caption };
}

const pictures = new Map<string, Promise<Picture | null>>();

/**
 * A picture of Figure N (panel `panel` when it can be told apart), fitted within `width` x `height` CSS pixels: looked
 * for on the page given first, then the pages after it, then those before. Null when no page holds the figure.
 */
export function figurePicture(pdf: PDFDocumentProxy, ref: FigureRef, from: number, width: number, height: number, sharp = 1): Promise<Picture | null> {
  const key = `${pdf.fingerprints[0]}:${ref.n}:${ref.panel}:${from}:${width}:${height}:${sharp}`;
  let found = pictures.get(key);
  if (!found) {
    found = (async () => {
      const order = [from];
      for (let k = 1; k < pdf.numPages; k++) for (const page of [from + k, from - k]) if (page >= 1 && page <= pdf.numPages) order.push(page);
      for (const number of order) {
        const page = await pageParts(pdf, number);
        const figure = figureBox(page, ref.n);
        if (!figure) continue;
        const clip = (ref.panel && panelBox(page, figure, ref.panel)) || figure;
        return { ...(await draw(await pdf.getPage(number), clip, width, height, sharp)), page: number, at: clip.y0 / page.height, caption: figure.caption };
      }
      return null;
    })();
    pictures.set(key, found);
  }
  return found;
}

/** The clip drawn to fit `width` x `height` CSS pixels (at most 4 times the page's size), with `sharp` times the pixels so it can be enlarged that far and stay sharp (at most 16 million pixels). */
async function draw(page: PDFPageProxy, clip: Box, width: number, height: number, sharp: number): Promise<Omit<Picture, "page" | "at" | "caption">> {
  const ratio = window.devicePixelRatio || 1;
  const fit = Math.min(width / (clip.x1 - clip.x0), height / (clip.y1 - clip.y0), 4);
  const most = Math.sqrt(16e6 / ((clip.x1 - clip.x0) * fit * ratio * (clip.y1 - clip.y0) * fit * ratio));
  const extra = Math.max(1, Math.min(sharp, most));
  const scale = fit * ratio * extra;
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil((clip.x1 - clip.x0) * scale);
  canvas.height = Math.ceil((clip.y1 - clip.y0) * scale);
  await page.render({ canvas, viewport, background: "#fff", transform: [1, 0, 0, 1, -clip.x0 * scale, -clip.y0 * scale] }).promise;
  return { url: canvas.toDataURL("image/png"), width: canvas.width / ratio / extra, height: canvas.height / ratio / extra };
}

/** "Fig. 1a", "Figure 2(b)", "Figs. 3" in `text` around the characters `from` to `to`: the figure and the panel letter. */
export function figureIn(text: string, from: number, to: number, linkedToFigure: boolean): (FigureRef & { from: number; to: number }) | null {
  const pattern = linkedToFigure ? /(?:(?:Fig(?:ure)?s?\.?|Extended Data Fig\.?)\s*)?(\d+)\s*(?:\(([a-z])\)|([a-z])(?![a-z]))?/gi : /(?:Fig(?:ure)?s?\.?|Extended Data Fig\.?)\s*(\d+)\s*(?:\(([a-z])\)|([a-z])(?![a-z]))?/gi;
  for (const match of text.matchAll(pattern)) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    if (to < start || from > end) continue;
    return { n: Number(match[1]), panel: match[2] ?? match[3] ?? null, from: start, to: end };
  }
  return null;
}
