/*
 * The words of a reference entry, read in the reader itself (spec/reader/citations.md): the entry's label and DOI, the
 * registry reference it is, the library paper it names, and whether it is a reference at all. Values in, values out;
 * the server only hands over its stored data (the paper, the library list), so a citation reads the same against any
 * server version.
 */

export type RegistryReference = Record<string, unknown>;
export type Titled = { id: string; title: string; year: number | null; doi: string | null };

const DASHES = "\u2010\u2011\u2012\u2013\u2014\u2015\u2212\ufe63\uff0d";
const DROPPED = "\u00ad\u200b\u200c\u200d\ufeff";
const QUOTES: Record<string, string> = { "\u2018": "'", "\u2019": "'", "\u201c": '"', "\u201d": '"', "\u00b4": "'" };
const STOP = new Set(["the", "and", "for", "with", "from", "into", "via", "its", "are", "was", "this", "that", "of", "in", "on", "a", "an", "to", "by", "at", "as"]);

const LABEL = /^\s*(?:\[([^\]\n]{1,40})\]|\(?(\d{1,3})[.)]?(?=\s))\s*/;
const NOT_A_REFERENCE = /^\s*(?:fig(?:ure)?s?\b|tab(?:le)?s?\b|eq(?:uation)?s?\b|sec(?:tion)?s?\b|algorithm|appendix|extended data|supplementary|\d+(?:\.\d+)+\s)/i;
const YEAR = /(?<!\d)(1[5-9]\d\d|20\d\d)(?!\d)/g;
const ARXIV = /(?:\barxiv[:\s]*|\babs\/)(\d{4}\.\d{4,5})/i;
const DOI_BROKEN = /(10\.\d{4,9}\/\S*?[-./_:;()])[ \t]*\n\s*(?=\S)/g;
const DOI_IN_TEXT = /\b10\.\d{4,9}\/[^\s"<>{}|\\^`]+/gi;
const HYPHEN_BREAK = /(?<=\p{L})[-\u00ad]\n(?=[a-z])/gu;
/* A back-reference word LaTeX's backref prints after an entry ("pages", its page numbers being links read elsewhere). */
const BACKREF = /\s+(?:cited on )?pages?\s*$/i;
const TRAILING = ".,;:'\"\u201d\u2019";

const isSpace = (ch: string) => /\s/.test(ch);

/** Text folded for matching: case, compatibility forms (ligatures), dashes, quotes, soft hyphens, hyphen breaks and runs of space. */
export function normalise(text: string): string {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (DROPPED.includes(ch)) continue;
    if (("-" + DASHES).includes(ch) && text[i + 1] === "\n" && /\p{L}$/u.test(out)) {
      i += 1;
      while (text[i + 1] === " " || text[i + 1] === "\t") i += 1;
      continue;
    }
    const folded = isSpace(ch) ? " " : DASHES.includes(ch) ? "-" : (QUOTES[ch] ?? ch.normalize("NFKC").toLowerCase());
    for (const part of folded) {
      if (!isSpace(part)) out += part;
      else if (out && !out.endsWith(" ")) out += " ";
    }
  }
  return out.trimEnd();
}

export function words(text: string): string[] {
  return normalise(text).replace(/[^\p{L}\p{N}]/gu, " ").split(" ").filter(Boolean);
}

/** A DOI as paperbank stores it: no resolver prefix, no trailing punctuation (a closing bracket stays when it closes one in the DOI), lower case. */
export function normaliseDoi(doi: string): string {
  let found = doi.trim().replace(/^(https?:\/\/)?(dx\.)?doi\.org\//i, "").replace(/^doi:\s*/i, "");
  while (found && (TRAILING + ")]").includes(found[found.length - 1])) {
    const last = found[found.length - 1];
    if (last === ")" || last === "]") {
      const opener = last === ")" ? "(" : "[";
      if (found.split(opener).length >= found.split(last).length) break;
    }
    found = found.slice(0, -1);
  }
  return found.toLowerCase();
}

function doiCandidates(text: string): string[] {
  const joined = text.replace(/(10\.\d{4,9}\/\S*?)-\n(\S)/g, "$1$2");
  const found: string[] = [];
  for (const match of joined.matchAll(DOI_IN_TEXT)) {
    const doi = normaliseDoi(match[0].split("](")[0]);
    const tail = doi.split("/").slice(1).join("/");
    if (tail && !found.includes(doi)) found.push(doi);
  }
  return found;
}

/** The printed label ("12", "VSP+17") and the entry's words, line breaks and hyphen breaks joined. */
export function entry(text: string): [string | null, string] {
  const joined = text.replace(HYPHEN_BREAK, "").split(/\s+/).filter(Boolean).join(" ").replace(BACKREF, "");
  const found = LABEL.exec(joined);
  if (!found) return [null, joined];
  return [found[1] ?? found[2], joined.slice(found[0].length)];
}

export function number(label: string | null): number | null {
  return label && /^\d+$/.test(label) ? Number(label) : null;
}

/** The first DOI printed in the entry, or the DOI form of the first arXiv number printed in it. */
export function printedDoi(text: string): string | null {
  const found = doiCandidates(text.replace(DOI_BROKEN, "$1"));
  if (found.length) return found[0];
  const arxiv = ARXIV.exec(text);
  return arxiv ? `10.48550/arxiv.${arxiv[1]}` : null;
}

export function years(text: string): number[] {
  return [...text.matchAll(YEAR)].map((match) => Number(match[1]));
}

function contentWords(text: string): Set<string> {
  return new Set(words(text).filter((word) => !STOP.has(word) && word.length > 1));
}

const shared = (a: Set<string>, b: Set<string>) => [...a].filter((word) => b.has(word)).length;
const field = (reference: RegistryReference, key: string) => (reference[key] == null ? "" : String(reference[key]));

/** A registry reference in words: its `unstructured` text, or its author, title, journal, volume, first page and year put together. */
export function registryText(reference: RegistryReference): string {
  if (reference.unstructured) return field(reference, "unstructured").split(/\s+/).filter(Boolean).join(" ");
  const parts = ["author", "article-title", "volume-title", "journal-title", "series-title"].filter((key) => reference[key]).map((key) => field(reference, key).trim());
  const numbers = ["volume", "first-page"].filter((key) => reference[key]).map((key) => field(reference, key));
  if (numbers.length && parts.length) parts[parts.length - 1] = `${parts[parts.length - 1]} ${numbers.join(", ")}`;
  else if (numbers.length) parts.push(numbers.join(", "));
  let text = "";
  for (const part of parts) {
    if (text) text += "?!.".includes(text[text.length - 1]) ? " " : ". ";
    text += part;
  }
  if (reference.year) text = text ? `${text} (${field(reference, "year")})` : field(reference, "year");
  return !text || text.endsWith(".") ? text : `${text}.`;
}

export function referenceTitle(reference: RegistryReference): string {
  return field(reference, "article-title") || field(reference, "volume-title");
}

/** Whether a registry reference is this entry: the same year, the same first author's surname, or `titleWordsMin` title words in common. */
function agrees(text: string, reference: RegistryReference, titleWordsMin: number): boolean {
  const theirs = registryText(reference);
  const printed = new Set(words(text));
  const mine = new Set(years(text));
  if (years(field(reference, "year") || theirs).some((year) => mine.has(year))) return true;
  const author = words(field(reference, "author"));
  const surname = author.length ? author.reduce((a, b) => (b.length > a.length ? b : a)) : (words(theirs)[0] ?? "");
  if (surname.length > 1 && printed.has(surname)) return true;
  return shared(contentWords(referenceTitle(reference) || theirs), contentWords(text)) >= titleWordsMin;
}

/** The registry reference that is this entry: the one of its number when the two agree, otherwise the one sharing the most words with it, when it shares at least `matchWordsMin`. */
export function registryReference(text: string, n: number | null, references: RegistryReference[], matchWordsMin: number, titleWordsMin: number): RegistryReference | null {
  if (n !== null && n >= 1 && n <= references.length && agrees(text, references[n - 1], titleWordsMin)) return references[n - 1];
  const mine = contentWords(text);
  let best: RegistryReference | null = null;
  let most = 0;
  for (const reference of references) {
    const count = shared(mine, contentWords(registryText(reference)));
    if (count > most) {
      best = reference;
      most = count;
    }
  }
  return most >= matchWordsMin ? best : null;
}

const keys = new Map<string, string>();
function titleKey(title: string): string {
  let key = keys.get(title);
  if (key === undefined) {
    key = words(title.replace(/<[^>]+>/g, " ")).join(" ");
    keys.set(title, key);
  }
  return key;
}

/** The library paper whose whole title, of at least `titleWordsMin` words, is printed in the entry or is `also` (the registry reference's title), and whose year is the entry's when the entry prints one. */
export function titled<T extends Titled>(text: string, also: string, papers: T[], titleWordsMin: number): T | null {
  const printed = ` ${titleKey(text)} `;
  const other = titleKey(also);
  const printedYears = new Set(years(text));
  for (const paper of papers) {
    const key = titleKey(paper.title || "");
    if (key.split(" ").filter(Boolean).length < titleWordsMin) continue;
    if (printedYears.size && (paper.year === null || !printedYears.has(paper.year))) continue;
    if (printed.includes(` ${key} `) || key === other) return paper;
  }
  return null;
}

/** A figure, table, equation or section is not a reference; an entry is one when its DOI, registry reference or library paper was found, or when it prints a year from 1500 to next year with at least two commas or full stops. */
export function isReference(text: string, found: boolean, thisYear: number): boolean {
  if (NOT_A_REFERENCE.test(text)) return false;
  if (found) return true;
  return years(text).some((year) => year <= thisYear + 1) && (text.match(/[,.]/g) ?? []).length >= 2;
}
