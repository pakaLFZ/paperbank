import { api } from "../api";
import { cached, type Found } from "./libraryCache";
import { isIdentified, printedForm, printsIdentifier, type Identifier } from "./identifier";

/**
 * The Library's answer for a typed DOI or arXiv id (spec/library/search.md), worked out in the app so any server
 * version serves it: Papers are those whose stored DOI is the identifier (from the whole library list, the kept one
 * when there is one) and those whose first page prints it (an arXiv stamp, a "DOI:" line; the server's full-text
 * search for the bare id). Every page that prints it is listed under In the text, so papers citing it show there.
 */
export async function findIdentified(id: Identifier): Promise<Found> {
  const [all, printed] = await Promise.all([
    cached("") ? Promise.resolve(cached("") as Found) : api.library(""),
    api.library(printedForm(id)).catch(() => ({ papers: [], pages: [] }) as Found),
  ]);
  const ids = new Set(all.papers.filter((paper) => isIdentified(paper.doi, id)).map((paper) => paper.id));
  const pages = printed.pages.filter((hit) => printsIdentifier(hit.snippet, id));
  for (const hit of pages) if (hit.page === 1) ids.add(hit.id);
  const known = new Map([...printed.papers, ...all.papers].map((paper) => [paper.id, paper]));
  return { papers: [...ids].flatMap((each) => known.get(each) ?? []), pages };
}
