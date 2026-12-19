import type { PDFDocumentProxy } from "pdfjs-dist";
import { spot, type Target } from "./peek";

/*
 * The words of a reference entry, read from the PDF where a citation link leads, and the bracketed number under the
 * pointer for a citation that is not a link (spec/reader/citations.md). The entry runs from its destination down to
 * where the next one begins, within its column: the next destination on the page (named, or any link's), the next
 * number when the entry is numbered, a line back at the entry's first indent when the entry hangs, or a wide gap. In a
 * numbered list a destination that does not fall on a numbered line is misplaced (some publishers' are), and nothing is read there.
 */

type Item = { x: number; y: number; w: number; h: number; text: string };
type Line = { x: number; y: number; h: number; text: string };

const MOST = 900;
/* LaTeX's own names for what is not a reference: hyperref names a figure "figure.3", a section "section.2". */
const NOT_CITED = /^(figure|table|(sub)*section\*?|paragraph|equation|chapter|appendix|page|hfootnote|footnote|item|algorithm|algocf|lstlisting|lstnumber|theorem|lemma|definition|proposition|corollary|ams|doc-start)\./i;
const BRACKETED = /\[\s*\d{1,3}(?:\s*[,;\u2013\u2014-]\s*\d{1,3})*\s*\]/g;

/** Whether a link's destination may be a reference: not one LaTeX named as a figure, table, equation or section. */
export function mayCite(href: string): boolean {
  let name: string;
  try {
    name = unescape(href.replace(/^#/, ""));
  } catch {
    return false;
  }
  return !NOT_CITED.test(name);
}

const destinations = new WeakMap<PDFDocumentProxy, Promise<unknown[][]>>();
const texts = new WeakMap<PDFDocumentProxy, Map<number, Promise<{ items: Item[]; middle: number }>>>();

/** Every named destination of the document and every link's destination, as explicit arrays; read once per document. */
function allDestinations(pdf: PDFDocumentProxy): Promise<unknown[][]> {
  let found = destinations.get(pdf);
  if (!found) {
    found = (async () => {
      const all: unknown[][] = [];
      const named = (await pdf.getDestinations().catch(() => ({}))) as Record<string, unknown>;
      for (const dest of Object.values(named)) if (Array.isArray(dest)) all.push(dest);
      const byName = new Map<string, Promise<unknown>>();
      for (let number = 1; number <= pdf.numPages; number++) {
        const page = await pdf.getPage(number);
        for (const annotation of await page.getAnnotations()) {
          if (annotation.subtype !== "Link" || !annotation.dest) continue;
          let dest: unknown = annotation.dest;
          if (typeof dest === "string") {
            if (!byName.has(dest)) byName.set(dest, pdf.getDestination(dest).catch(() => null));
            dest = await byName.get(dest);
          }
          if (Array.isArray(dest)) all.push(dest);
        }
      }
      return all;
    })();
    destinations.set(pdf, found);
  }
  return found;
}

/** Start reading the document's destinations, so the first card does not wait for them. */
export function warm(pdf: PDFDocumentProxy): void {
  void allDestinations(pdf);
}

function pageText(pdf: PDFDocumentProxy, number: number): Promise<{ items: Item[]; middle: number }> {
  let pages = texts.get(pdf);
  if (!pages) texts.set(pdf, (pages = new Map()));
  let found = pages.get(number);
  if (!found) {
    found = (async () => {
      const page = await pdf.getPage(number);
      const content = await page.getTextContent();
      const items: Item[] = [];
      for (const item of content.items) {
        if (!("str" in item) || !item.str) continue;
        items.push({ x: item.transform[4], y: item.transform[5], w: item.width, h: item.height || Math.hypot(item.transform[2], item.transform[3]), text: item.str });
      }
      return { items, middle: (page.view[0] + page.view[2]) / 2 };
    })();
    pages.set(number, found);
  }
  return found;
}

function lines(items: Item[]): Line[] {
  const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
  const rows: Item[][] = [];
  for (const item of sorted) {
    const row = rows[rows.length - 1];
    if (row && Math.abs(row[0].y - item.y) <= 0.5 * Math.max(row[0].h, item.h, 1)) row.push(item);
    else rows.push([item]);
  }
  const out: Line[] = [];
  for (const row of rows) {
    row.sort((a, b) => a.x - b.x);
    let text = "";
    let end = -Infinity;
    let height = 0;
    for (const item of row) {
      if (text && !/\s$/.test(text) && !/^\s/.test(item.text) && item.x - end > 0.2 * Math.max(item.h, 1)) text += " ";
      text += item.text;
      end = item.x + item.w;
      height = Math.max(height, item.h);
    }
    const first = row.find((item) => item.text.trim()) ?? row[0];
    if (text.trim()) out.push({ x: first.x, y: row[0].y, h: height || 1, text: text.trim() });
  }
  return out;
}

/** The line a destination begins: the first whose baseline lies below the destination's top by a quarter of its height, since a destination's top may lie on the baseline of the line before. */
function lineAt(column: Line[], top: number): number {
  return column.findIndex((line) => line.y <= top - 0.25 * line.h);
}

/** The words of the reference entry at a destination, its lines joined by line breaks, at most 900 characters; null when nothing is printed there. */
export async function entryAt(pdf: PDFDocumentProxy, target: Target): Promise<string | null> {
  if (target.top === null) return null;
  const top = target.top;
  const [{ items, middle }, dests, page] = await Promise.all([pageText(pdf, target.page), allDestinations(pdf), pdf.getPage(target.page)]);
  const near = items.filter((item) => item.w > 0 && item.y < top + 400 && item.y > top - 600);
  let crossing = 0;
  for (const item of near) if (item.x < middle - 6 && item.x + item.w > middle + 6) crossing++;
  const twoColumns = near.length > 0 && crossing <= near.length * 0.05 && near.some((item) => item.x > middle) && near.some((item) => item.x + item.w < middle);
  const below = near.filter((item) => item.y <= top - 0.25 * item.h).sort((a, b) => b.y - a.y);
  const right = twoColumns && (target.left ?? below[0]?.x ?? 0) >= middle - 6;
  const inColumn = (x: number, w: number) => !twoColumns || (right ? x >= middle - 6 : x + w <= middle + 6);
  const column = lines(items.filter((item) => inColumn(item.x, item.w)));
  const start = lineAt(column, top);
  if (start < 0) return null;
  let end = column.length;
  for (const dest of dests) {
    const place = dest[0];
    const here = typeof place === "number" ? place === target.page - 1 : (place as { num?: number; gen?: number } | null)?.num === page.ref?.num && (place as { gen?: number }).gen === page.ref?.gen;
    if (!here) continue;
    const { top: other, left } = spot(dest);
    if (other === null || (left !== null && !inColumn(left, 0))) continue;
    const begins = lineAt(column, other);
    if (begins > start && begins < end) end = begins;
  }
  const first = column[start];
  const label = labelOf(first.text);
  let numbered = 0;
  for (const line of column.slice(start + 1, start + 13)) if (labelOf(line.text) !== null) numbered++;
  if (label === null && numbered >= 2) return null;
  const next = label !== null ? new RegExp(`^\\[?${label + 1}[\\].]?(?:\\s|$)`) : null;
  const hangs = start + 1 < end && column[start + 1].x > first.x + 2;
  const words = [first.text];
  for (let index = start + 1; index < end; index++) {
    const line = column[index];
    if (next?.test(line.text)) break;
    if (hangs && index > start + 1 && line.x <= first.x + 1) break;
    if (column[index - 1].y - line.y > 2.4 * line.h) break;
    words.push(line.text);
  }
  const text = words.join("\n").slice(0, MOST);
  return text.trim() ? text : null;
}

/** The number an entry is printed under ("12." or "[12]"), or null. */
export function labelOf(text: string): number | null {
  const found = /^\[?(\d{1,3})[\].]?(?:\s|$)/.exec(text);
  return found ? Number(found[1]) : null;
}

/** The bracketed number a link is drawn over ("[12]", or the 3 of "[3–6]"), read from the page's text layer, since the link itself holds no words; null when its words are not a bracketed number. */
export function linkNumber(link: HTMLElement): number | null {
  const box = link.getBoundingClientRect();
  const layer = link.closest(".page")?.querySelector(".textLayer");
  if (!layer) return null;
  const range = document.createRange();
  const walker = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const span = node.parentElement;
    const parent = span?.getBoundingClientRect();
    if (!span || !parent || parent.bottom < box.top || parent.top > box.bottom || parent.right < box.left || parent.left > box.right) continue;
    let first = -1;
    let last = -1;
    for (let index = 0; index < (node.textContent?.length ?? 0); index++) {
      range.setStart(node, index);
      range.setEnd(node, index + 1);
      const glyph = range.getBoundingClientRect();
      const x = glyph.left + glyph.width / 2;
      const y = glyph.top + glyph.height / 2;
      if (x < box.left || x > box.right || y < box.top || y > box.bottom) continue;
      if (first < 0) first = index;
      last = index;
    }
    if (first < 0) continue;
    const { text, start } = aroundSpan(span);
    return bracketedIn(text, start + first, start + last + 1)?.n ?? null;
  }
  return null;
}

/** A bracketed citation number under the pointer ("[12]", "[3, 7]", "[3–5]"): the number pointed at and where it is drawn. */
export function numberAt(target: EventTarget | null, x: number, y: number): { n: number; span: Element; rect: DOMRect } | null {
  const span = (target as HTMLElement | null)?.closest?.(".textLayer span");
  if (!span || !span.textContent || !/[[\]\d]/.test(span.textContent)) return null;
  const caret = caretAt(x, y);
  if (!caret || !span.contains(caret.node) || caret.node.nodeType !== Node.TEXT_NODE) return null;
  const { text, start } = aroundSpan(span);
  const nodeStart = start + offsetIn(span, caret.node);
  const found = bracketedIn(text, nodeStart + caret.offset, nodeStart + caret.offset);
  if (!found) return null;
  let rect = span.getBoundingClientRect();
  if (found.from >= nodeStart && found.to <= nodeStart + (caret.node.textContent?.length ?? 0)) {
    const range = document.createRange();
    range.setStart(caret.node, found.from - nodeStart);
    range.setEnd(caret.node, found.to - nodeStart);
    rect = range.getBoundingClientRect();
  }
  return { n: found.n, span, rect };
}

/** A text-layer span's words with up to three spans either side on its line, and where the span's own words start in them. */
function aroundSpan(span: Element): { text: string; start: number } {
  const before: Node[] = [];
  const after: Node[] = [];
  for (let node = span.previousSibling; node && before.length < 3 && node.nodeName !== "BR"; node = node.previousSibling) before.unshift(node);
  for (let node = span.nextSibling; node && after.length < 3 && node.nodeName !== "BR"; node = node.nextSibling) after.push(node);
  let text = "";
  for (const node of before) text += node.textContent ?? "";
  const start = text.length;
  text += span.textContent ?? "";
  for (const node of after) text += node.textContent ?? "";
  return { text, start };
}

/** The number of a bracketed group that covers the characters from `from` to `to`, the one nearest their middle. */
function bracketedIn(text: string, from: number, to: number): { n: number; from: number; to: number } | null {
  const middle = (from + to) / 2;
  for (const group of text.matchAll(BRACKETED)) {
    const start = group.index ?? 0;
    if (to < start || from > start + group[0].length) continue;
    let best: { n: number; from: number; to: number } | null = null;
    for (const number of group[0].matchAll(/\d{1,3}/g)) {
      const at = start + (number.index ?? 0);
      const found = { n: Number(number[0]), from: at, to: at + number[0].length };
      if (!best || Math.abs(middle - (found.from + found.to) / 2) < Math.abs(middle - (best.from + best.to) / 2)) best = found;
    }
    return best;
  }
  return null;
}

function offsetIn(span: Element, node: Node): number {
  let offset = 0;
  const walker = document.createTreeWalker(span, NodeFilter.SHOW_TEXT);
  for (let each = walker.nextNode(); each && each !== node; each = walker.nextNode()) offset += each.textContent?.length ?? 0;
  return offset;
}

function caretAt(x: number, y: number): { node: Node; offset: number } | null {
  const position = (document as { caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null }).caretPositionFromPoint?.(x, y);
  if (position) return { node: position.offsetNode, offset: position.offset };
  const range = (document as { caretRangeFromPoint?: (x: number, y: number) => Range | null }).caretRangeFromPoint?.(x, y);
  return range ? { node: range.startContainer, offset: range.startOffset } : null;
}
