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

export function forgetCitations(): void {
  asked.clear();
  answered.clear();
}
