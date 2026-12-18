import type { PDFDocumentProxy } from "pdfjs-dist";

/** One row of a paper's structure: where it leads is the PDF's own destination, or a page and a height on it (PDF points from the page's foot). */
export type Entry = { title: string; dest: string | unknown[] | null; page: number | null; top: number | null; items: Entry[] };

type OutlineNode = { title: string; dest: string | unknown[] | null; items?: OutlineNode[] };
type Line = { text: string; size: number; page: number; top: number; base: number };
type Heading = { title: string; level: number; page: number; top: number; sized: boolean; size: number };

const NUMBER = /^(?:(\d{1,2}(?:\.\d{1,2}){0,3})\.?|([IVX]{1,6})\.|([A-Z])\.)\s+(\S.*)$/;
const NAMED =
  /^(abstract|introduction|background|related work|theory|methods?|methodology|materials and methods|experimental(?: section| details| methods)?|computational (?:methods|details)|results|results and discussion|discussion|conclusions?|concluding remarks|summary|outlook|acknowledge?ments?|references|bibliography|appendix(?: [a-z0-9])?(?::.*)?|supporting information|supplementary (?:information|materials?)|data availability(?: statement)?|author contributions|competing interests|conflicts? of interest)$/i;
const RUN_IN = /^((?:\d{1,2}(?:\.\d{1,2}){0,3}\.?|[IVX]{1,6}\.|[A-Z]\.)\s+[^.:]{3,80}?)[.:] [A-Z]/;
const CAPTION = /^(fig(ure)?\.?|table|scheme|eq(uation)?\.?)\s*\d/i;

const read = new WeakMap<PDFDocumentProxy, Promise<Entry[]>>();

/**
 * A paper's structure as a tree of headings. The PDF's own outline when it has one; otherwise the headings are found
 * in the text (paperbank's own rule of thumb): a short line that is numbered as a section ("2.1 Methods",
 * "IV. RESULTS", "A. Diffusion"), or carries a usual section name ("Abstract", "References"), or is set clearly larger
 * than the body text. Read once per paper.
 */
export function structureOf(pdf: PDFDocumentProxy): Promise<Entry[]> {
  let made = read.get(pdf);
  if (!made) {
    made = (async () => {
      const outline = ((await pdf.getOutline()) as OutlineNode[] | null) ?? [];
      if (rows(outline) >= 3) return Promise.all(outline.map((node) => fromOutline(pdf, node)));
      return tree(headings(await linesOf(pdf)));
    })();
    read.set(pdf, made);
  }
  return made;
}

/* An outline of one or two rows (often only the title) says nothing about the sections. */
function rows(nodes: OutlineNode[]): number {
  return nodes.reduce((sum, node) => sum + 1 + rows(node.items ?? []), 0);
}

/* An outline row keeps its own destination for the jump, and the page it lands on for the number at its right. */
async function fromOutline(pdf: PDFDocumentProxy, node: OutlineNode): Promise<Entry> {
  const [page, items] = await Promise.all([pageOf(pdf, node.dest), Promise.all((node.items ?? []).map((child) => fromOutline(pdf, child)))]);
  return { title: node.title, dest: node.dest, page, top: null, items };
}

async function pageOf(pdf: PDFDocumentProxy, dest: string | unknown[] | null): Promise<number | null> {
  try {
    const explicit = typeof dest === "string" ? await pdf.getDestination(dest) : dest;
    const target = explicit?.[0];
    if (target === undefined || target === null) return null;
    return (typeof target === "number" ? target : await pdf.getPageIndex(target as { num: number; gen: number })) + 1;
  } catch {
    return null;
  }
}

/* The page's text as lines: pieces on one baseline that follow each other; a wide gap (another column) starts a new line. A line's size is that of most of its letters, so one large symbol does not make a line a heading. */
async function linesOf(pdf: PDFDocumentProxy): Promise<Line[]> {
  const lines: Line[] = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const content = await (await pdf.getPage(n)).getTextContent();
    let open: (Line & { end: number; letters: number }) | null = null;
    let spaced = false;
    for (const item of content.items) {
      if (!("str" in item)) continue;
      const [, skew, c, d, x, y] = item.transform as number[];
      const size = Math.hypot(c, d);
      if (Math.abs(skew) > 0.01 || !size) continue;
      if (!item.str.trim()) {
        spaced = true;
        continue;
      }
      const gap = open ? x - open.end : 0;
      const alike = open ? Math.abs(size - open.size) < 0.6 || (Math.abs(size - open.size) < 0.35 * Math.max(size, open.size) && gap < size) : false;
      if (open && alike && Math.abs(y - open.base) < size * 0.4 && gap < size * 2.5 && gap > -size) {
        const apart = spaced || gap > size * 0.15;
        open.text += (apart && !open.text.endsWith(" ") && !item.str.startsWith(" ") ? " " : "") + item.str;
        open.end = x + item.width;
        open.size = (open.size * open.letters + size * item.str.length) / (open.letters + item.str.length);
        open.letters += item.str.length;
      } else {
        open = { text: item.str, size, page: n, top: y + size, end: x + item.width, base: y, letters: item.str.length };
        lines.push(open);
      }
      spaced = false;
    }
  }
  return lines;
}

/* The size most of the letters are set in. */
function bodySize(lines: Line[]): number {
  const letters = new Map<number, number>();
  for (const line of lines) {
    const size = Math.round(line.size * 2) / 2;
    letters.set(size, (letters.get(size) ?? 0) + line.text.length);
  }
  let best = 10;
  let most = 0;
  for (const [size, count] of letters) {
    if (count > most) {
      most = count;
      best = size;
    }
  }
  return best;
}

const sameWords = (text: string) => text.replace(/\d+/g, "").trim().toLowerCase();

const ROMAN: Record<string, number> = { I: 1, V: 5, X: 10 };

function romanValue(mark: string): number {
  let total = 0;
  for (let k = 0; k < mark.length; k++) {
    const value = ROMAN[mark[k]];
    total += value < (ROMAN[mark[k + 1]] ?? 0) ? -value : value;
  }
  return total;
}

/* Where the numbering stands: a numbered line is a heading only when it is the next one in its series (I, II, III; A, B, C under each; 2.1, 2.2), which is what tells "A. Diffusion" from an author "M. Asta" or a reference. */
type Series = { roman: number; letter: string; arabic: number[] };
const next = (value: number, last: number) => value > last && value <= last + 2;

/* The level a numbered line has as a heading, or null: "2.1 Methods" is 2, "IV. RESULTS" 1, "A. Diffusion" 2. */
function numberedLevel(text: string, words: number, strong: boolean, series: Series): number | null {
  const m = NUMBER.exec(text);
  if (!m) return null;
  const rest = m[4];
  if (!/^[A-Z]/.test(rest) || rest.includes(",") || /(^|\s)[A-Z]\.(\s|$)/.test(rest)) return null;
  if (!strong && rest !== rest.toUpperCase() && words > 9) return null;
  if (m[1]) {
    const parts = m[1].split(".").map(Number);
    const depth = parts.length;
    if (parts.slice(0, depth - 1).some((part, k) => part !== series.arabic[k])) return null;
    if (!next(parts[depth - 1], series.arabic.length >= depth ? series.arabic[depth - 1] : 0)) return null;
    series.arabic = parts;
    if (series.roman > 0 && depth === 1) return series.letter ? 3 : 2;
    series.letter = "";
    return depth;
  }
  const mark = m[2] ?? m[3];
  const letterNext = mark.length === 1 && (series.letter ? next(mark.charCodeAt(0), series.letter.charCodeAt(0)) : mark <= "B");
  if (m[2] && !(letterNext && series.letter) && next(romanValue(mark), series.roman)) {
    series.roman = romanValue(mark);
    series.letter = "";
    series.arabic = [];
    return 1;
  }
  if (!letterNext) return null;
  series.letter = mark;
  if (series.roman > 0) series.arabic = [];
  return 2;
}

function headings(lines: Line[]): Heading[] {
  const body = bodySize(lines);
  const pagesWith = new Map<string, Set<number>>();
  for (const line of lines) {
    const key = sameWords(line.text);
    if (!pagesWith.has(key)) pagesWith.set(key, new Set());
    pagesWith.get(key)!.add(line.page);
  }
  const found: Heading[] = [];
  let series: Series = { roman: 0, letter: "", arabic: [] };
  let afterReferences = false;
  lines.forEach((line, k) => {
    let text = line.text.replace(/\s+/g, " ").trim();
    /* A heading that runs into its paragraph ("4.1. Local Optimization. In the first...") ends at its own full stop. */
    const ranIn = RUN_IN.exec(text);
    if (ranIn && !/\s[A-Z]$/.test(ranIn[1])) text = ranIn[1];
    const words = text.split(" ").length;
    if (text.length < 3 || text.length > 110 || words > 14 || /[,;.]$/.test(text) || CAPTION.test(text) || !/[A-Za-z]{3}/.test(text)) return;
    if ((pagesWith.get(sameWords(text))?.size ?? 0) >= 3 || line.size < body * 0.8) return;
    const strong = line.size >= body * 1.18;
    const bare = text.replace(/^(?:\d{1,2}(?:\.\d{1,2})*\.?|[IVX]{1,6}\.|[A-Z]\.)\s+/, "");
    let level = afterReferences ? null : numberedLevel(text, words, strong, series);
    /* The numbering starting again at 1 (or I): what was found so far was a table of contents when it is many rows on a page or two, and is dropped. */
    const contentsSoFar = found.length >= 6 && found[found.length - 1].page - found[0].page <= 2;
    if (!level && (series.roman >= 2 || (series.roman === 0 && series.arabic[0] >= 2)) && (!afterReferences || contentsSoFar)) {
      const fresh: Series = { roman: 0, letter: "", arabic: [] };
      level = /^(?:1\.?|I\.)\s/.test(text) ? numberedLevel(text, words, strong, fresh) : null;
      if (level) {
        series = fresh;
        if (contentsSoFar) {
          found.length = 0;
          afterReferences = false;
        }
      }
    }
    let heading: Heading | null = null;
    if (level) {
      /* A heading set in its own size may run onto a second line. */
      const under = lines[k + 1];
      if (!ranIn && under && under.page === line.page && Math.abs(under.size - line.size) < 0.3 && Math.abs(line.size - body) > 0.4 && line.base - under.base > 0 && line.base - under.base < line.size * 1.6 && under.text.length < 60 && !NUMBER.test(under.text)) text = (text.endsWith("-") ? text.slice(0, -1) : text + " ") + under.text.replace(/\s+/g, " ").trim();
      heading = { title: text, level, page: line.page, top: line.top, sized: false, size: line.size };
    } else if (NAMED.test(bare)) {
      afterReferences = afterReferences || /^(references|bibliography)$/i.test(bare);
      heading = { title: text, level: 1, page: line.page, top: line.top, sized: false, size: line.size };
    } else if (strong && line.page > 1 && /^[A-Z0-9]/.test(text) && words <= 10 && !/[.?!] [A-Z]/.test(text)) {
      heading = { title: text, level: 1, page: line.page, top: line.top, sized: true, size: line.size };
    }
    const last = found[found.length - 1];
    if (heading && !(last && last.title === heading.title && last.page === heading.page)) found.push(heading);
  });
  const sizes = [...new Set(found.filter((h) => h.sized).map((h) => Math.round(h.size * 2) / 2))].sort((a, b) => b - a);
  for (const heading of found) if (heading.sized) heading.level = Math.min(3, sizes.indexOf(Math.round(heading.size * 2) / 2) + 1);
  return found;
}

function tree(found: Heading[]): Entry[] {
  const top: Entry[] = [];
  const open: { level: number; entry: Entry }[] = [];
  for (const heading of found) {
    const entry: Entry = { title: heading.title, dest: null, page: heading.page, top: heading.top, items: [] };
    while (open.length && open[open.length - 1].level >= heading.level) open.pop();
    (open.length ? open[open.length - 1].entry.items : top).push(entry);
    open.push({ level: heading.level, entry });
  }
  return top;
}
