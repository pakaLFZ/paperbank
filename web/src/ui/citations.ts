import { api, type Citation } from "../api";

/*
 * Each paper's citation is asked for once and kept, so the Cite menu opens already filled: pointing at the Cite
 * button (or opening a paper) starts the request, and the menu reads the answer. Choosing another style on the
 * Settings page empties the store.
 */

const asked = new Map<string, Promise<Citation>>();
const answered = new Map<string, Citation>();

export function citation(paper: string): Promise<Citation> {
  let pending = asked.get(paper);
  if (!pending) {
    pending = api.cite(paper).then((found) => {
      answered.set(paper, found);
      return found;
    });
    pending.catch(() => asked.delete(paper));
    asked.set(paper, pending);
  }
  return pending;
}

export function citationNow(paper: string): Citation | null {
  return answered.get(paper) ?? null;
}

export function prefetchCitation(paper: string): void {
  void citation(paper).catch(() => undefined);
}

/* A cited paper that is not in the library, by its DOI: the registry's record in the chosen style, asked for once. */
const works = new Map<string, Promise<string>>();

export function citedWork(doi: string): Promise<string> {
  let pending = works.get(doi);
  if (!pending) {
    pending = api.citedWork(doi).then((found) => found.citation.text);
    pending.catch(() => works.delete(doi));
    works.set(doi, pending);
  }
  return pending;
}

export function forgetCitations(): void {
  asked.clear();
  answered.clear();
  works.clear();
}
