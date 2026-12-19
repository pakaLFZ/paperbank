import { api, type Paper, type Reference } from "../api";
import { entry, isReference, normaliseDoi, number, printedDoi, referenceTitle, registryReference, registryText, titled, type RegistryReference } from "./citedText";

/*
 * What a citation points to, worked out in the reader (spec/reader/citations.md). The server is asked only for what it
 * stores, with requests every paperbank server answers: the paper (its DOI) and the library list. The paper's reference
 * list comes from the registry (Crossref) by the paper's DOI. Each is asked for once per page and kept.
 */

/** Least content words an entry shares with a registry reference to be taken as it, and least words of a library title to be matched in an entry. */
const MATCH_WORDS_MIN = 5;
const TITLE_WORDS_MIN = 4;
const REGISTRY = "https://api.crossref.org/works/";

const lists = new Map<string, Promise<RegistryReference[]>>();
const listed = new Map<string, RegistryReference[]>();
let library: Promise<Paper[]> | null = null;

function kept<T>(store: Map<string, Promise<T>>, key: string, ask: () => Promise<T>): Promise<T> {
  let pending = store.get(key);
  if (!pending) {
    pending = ask();
    pending.catch(() => store.delete(key));
    store.set(key, pending);
  }
  return pending;
}

/** The paper's reference list as the registry has it, in printed order; empty when the paper has no DOI or the registry has no list. */
function referenceList(paper: string): Promise<RegistryReference[]> {
  return kept(lists, paper, async () => {
    const doi = (await api.paper(paper)).doi;
    if (!doi || doi.startsWith("10.48550/")) return [];
    const answer = await fetch(REGISTRY + encodeURIComponent(doi));
    if (!answer.ok) return [];
    const found = (await answer.json()) as { message?: { reference?: RegistryReference[] } };
    const references = found.message?.reference ?? [];
    listed.set(paper, references);
    return references;
  }).catch(() => []);
}

function libraryPapers(): Promise<Paper[]> {
  if (!library) {
    library = api.library("").then((found) => found.papers);
    library.catch(() => (library = null));
  }
  return library;
}

/** The library paper with that DOI, otherwise the one whose title is printed in the entry or is the registry reference's title. */
function libraryPaper(papers: Paper[], doi: string | null, text: string, also: string): [Paper | null, Reference["by"]] {
  const byDoi = doi ? papers.find((paper) => paper.doi && normaliseDoi(paper.doi) === doi) : undefined;
  if (byDoi) return [byDoi, "doi"];
  const found = titled(text, also, papers, TITLE_WORDS_MIN);
  return found ? [found, "title"] : [null, null];
}

/** Start asking for what the cards of this paper need, as it opens, so no card waits on the registry. */
export function prepareCitations(paper: string): void {
  void referenceList(paper);
  void libraryPapers().catch(() => undefined);
}

/**
 * The reference a citation names: by the entry as printed at the link's destination (`text`), or by a bracketed
 * number in the registry's list (`n`). Null when neither leads to a reference. An entry read from the PDF is matched
 * against the registry's list only when the list is already here: the card never waits on the registry.
 */
export async function citedReference(paper: string, asked: { text?: string; n?: number }): Promise<Reference | null> {
  const printed = asked.text ?? "";
  if (!printed.trim() && asked.n === undefined) return null;
  const [label, read] = entry(printed);
  const [references, papers] = await Promise.all([read ? (listed.get(paper) ?? []) : referenceList(paper), libraryPapers()]);
  const n = number(label) ?? asked.n ?? null;
  let text = read;
  let source: Reference["source"] = "pdf";
  let reference: RegistryReference | null = null;
  if (text) reference = registryReference(text, n, references, MATCH_WORDS_MIN, TITLE_WORDS_MIN);
  else if (n !== null && n >= 1 && n <= references.length) {
    reference = references[n - 1];
    text = registryText(reference);
    source = "registry";
  } else return null;
  const words = source === "pdf" ? printed : text;
  const doi = printedDoi(words) ?? (reference?.DOI ? normaliseDoi(String(reference.DOI)) : null);
  const [found, by] = libraryPaper(papers, doi, text, reference ? referenceTitle(reference) : "");
  if (!isReference(words, Boolean(doi || reference || found), new Date().getFullYear())) return null;
  const shown = found ? { id: found.id, label: found.label, title: found.title, authors: found.authors, year: found.year, container: found.container } : null;
  return { n, label, text, doi, by, paper: shown, citation: null, source };
}
