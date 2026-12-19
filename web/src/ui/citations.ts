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

/*
 * A cited paper that is not in the library, by its DOI: the registry's citation of it in the chosen style (Settings),
 * asked of doi.org by content negotiation from the reader itself, once per DOI.
 */
const works = new Map<string, Promise<string>>();
let style: Promise<string> | null = null;

function chosenStyle(): Promise<string> {
  if (!style) {
    style = api.settings().then((found) => found.cite_style);
    style.catch(() => (style = null));
  }
  return style;
}

export function citedWork(doi: string): Promise<string> {
  let pending = works.get(doi);
  if (!pending) {
    pending = chosenStyle().then(async (chosen) => {
      const answer = await fetch(`https://doi.org/${doi}`, { headers: { Accept: `text/x-bibliography; style=${chosen}` } });
      const text = answer.ok ? (await answer.text()).replace(/<[^>]+>/g, "").trim() : "";
      if (!text) throw new Error(`no citation for ${doi}`);
      return text;
    });
    pending.catch(() => works.delete(doi));
    works.set(doi, pending);
  }
  return pending;
}

export function forgetCitations(): void {
  asked.clear();
  answered.clear();
  works.clear();
  style = null;
}
