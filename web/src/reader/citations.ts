import type { PDFDocumentProxy } from "pdfjs-dist";
import { figureIn, type FigureRef } from "./figures";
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

/** The words on a link's line (the link itself holds none, so they are read from the page's text layer) and where the link's own characters are in them. */
function linkWords(link: HTMLElement): { text: string; first: number; last: number } | null {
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
    return { text, first: start + first, last: start + last + 1 };
  }
  return null;
}

/** The bracketed number a link is drawn over ("[12]", or the 3 of "[3–6]") and every number of its group (3, 4, 5, 6); null when its words are not a bracketed number. */
export function linkGroup(link: HTMLElement): { n: number; group: number[] } | null {
  const words = linkWords(link);
  if (!words) return null;
  const found = bracketedIn(words.text, words.first, words.last) ?? bareIn(words.text, words.first, words.last);
  return found ? { n: found.n, group: found.group } : null;
}

/** A citation group printed without brackets, as superscripts are ("41,42,15", "3–6"): the run of numbers, commas and dashes around a link's characters, when the link covers a number. */
function bareIn(text: string, from: number, to: number): { n: number; group: number[] } | null {
  const own = /^\d{1,3}$/.exec(text.slice(from, to).trim());
  if (!own) return null;
  let start = from;
  let end = to;
  while (start > 0 && /[\d,;\u2013\u2014\u2009 -]/.test(text[start - 1])) start--;
  while (end < text.length && /[\d,;\u2013\u2014\u2009 -]/.test(text[end])) end++;
  const run = text.slice(start, end).trim().replace(/^[,;\u2013\u2014-]+|[,;\u2013\u2014-]+$/g, "");
  const group = /^\d{1,3}(?:\s*[,;\u2013\u2014-]\s*\d{1,3})*$/.test(run) ? groupOf(run) : [Number(own[0])];
  return { n: Number(own[0]), group: group.includes(Number(own[0])) ? group : [Number(own[0])] };
}

export function linkNumber(link: HTMLElement): number | null {
  return linkGroup(link)?.n ?? null;
}

/** The figure a link to a figure names, with its panel letter when one follows ("Fig. 1a": the link may cover "1" alone). */
export function linkFigure(link: HTMLElement, toFigure: boolean): FigureRef | null {
  const words = linkWords(link);
  return words ? figureIn(words.text, words.first, words.last, toFigure) : null;
}

/** A mention of a figure under the pointer ("Fig. 1a", "Figure 2(b)") that is not a link. */
export function figureAt(target: EventTarget | null, x: number, y: number): { ref: FigureRef; span: Element; rect: DOMRect } | null {
  const span = (target as HTMLElement | null)?.closest?.(".textLayer span");
  if (!span || !span.textContent) return null;
  const caret = caretAt(x, y);
  if (!caret || !span.contains(caret.node) || caret.node.nodeType !== Node.TEXT_NODE) return null;
  const { text, start } = aroundSpan(span);
  const at = start + offsetIn(span, caret.node) + caret.offset;
  const found = figureIn(text, at, at, false);
  if (!found) return null;
  return { ref: { n: found.n, panel: found.panel }, span, rect: span.getBoundingClientRect() };
}

/** A bracketed citation number under the pointer ("[12]", "[3, 7]", "[3–5]"): the number pointed at and where it is drawn. */
export function numberAt(target: EventTarget | null, x: number, y: number): { n: number; group: number[]; span: Element; rect: DOMRect } | null {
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
  return { n: found.n, group: found.group, span, rect };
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
function bracketedIn(text: string, from: number, to: number): { n: number; from: number; to: number; group: number[] } | null {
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
    return best ? { ...best, group: groupOf(group[0]) } : null;
  }
  return null;
}

/** Every number of a bracketed group, a range written out ("[3, 7–9]": 3, 7, 8, 9), at most 60. */
function groupOf(words: string): number[] {
  const numbers: number[] = [];
  for (const part of words.replace(/[[\]]/g, "").split(/[,;]/)) {
    const [a, b] = part.split(/[\u2013\u2014-]/).map((each) => Number(each.trim()));
    if (!Number.isFinite(a)) continue;
    const end = Number.isFinite(b) && b > a && b - a <= 60 ? b : a;
    for (let k = a; k <= end && numbers.length < 60; k++) if (!numbers.includes(k)) numbers.push(k);
  }
  return numbers;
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

const numbered = new WeakMap<PDFDocumentProxy, Promise<Map<number, Target>>>();

/** Where each numbered entry of the reference list begins: the destinations of the document (named ones, and every link's, since pdf.js lists no names for many PDFs) whose entries print a number; read once per document. */
function numberedEntries(pdf: PDFDocumentProxy): Promise<Map<number, Target>> {
  let found = numbered.get(pdf);
  if (!found) {
    found = (async () => {
      const out = new Map<number, Target>();
      const seen = new Set<string>();
      for (const dest of await allDestinations(pdf)) {
        const place = dest[0];
        const index = typeof place === "number" ? place : await pdf.getPageIndex(place as { num: number; gen: number }).catch(() => -1);
        if (index < 0) continue;
        const target = { page: index + 1, ...spot(dest) };
        const key = `${target.page}:${target.top}:${target.left}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const label = labelOf((await entryAt(pdf, target)) ?? "");
        if (label !== null && !out.has(label)) out.set(label, target);
      }
      return out;
    })();
    numbered.set(pdf, found);
  }
  return found;
}

/** The words of reference entry `n` of a numbered list, read from the PDF; null when no entry prints that number. */
export async function entryNumbered(pdf: PDFDocumentProxy, n: number): Promise<string | null> {
  const known = await numberedEntries(pdf);
  const target = known.get(n) ?? (await printedLabel(pdf, known, n));
  return target ? entryAt(pdf, target) : null;
}

/** Entry `n` when no link leads to it (the 13 of "[12–14]"): the line printed under its number, looked for from the nearest entry before it that a link leads to, on its page and the two after, column by column. */
async function printedLabel(pdf: PDFDocumentProxy, known: Map<number, Target>, n: number): Promise<Target | null> {
  let before: Target | null = null;
  let best = -1;
  for (const [label, target] of known) if (label < n && label > best) [best, before] = [label, target];
  if (!before) return null;
  const printed = new RegExp(`^\\[?${n}[\\].]?(?:\\s|$)`);
  for (let page = before.page; page <= Math.min(before.page + 2, pdf.numPages); page++) {
    const { items, middle } = await pageText(pdf, page);
    for (const half of [items.filter((item) => item.x + item.w <= middle + 6), items.filter((item) => item.x >= middle - 6), items]) {
      const line = lines(half).find((each) => printed.test(each.text) && (page > before.page || before.top === null || each.y < before.top));
      if (line) return { page, top: line.y + line.h, left: line.x };
    }
  }
  return null;
}
