/**
 * A DOI or an arXiv id typed into the Library's search field (spec/library/search.md), read without the server.
 * Accepted forms: "10.1103/PhysRevB.64.184307", "doi:10.…", "https://doi.org/10.…", "1703.06114", "1703.06114v3",
 * "arXiv:1703.06114", "https://arxiv.org/abs/1703.06114" (or /pdf/…), and the old ids such as "hep-th/9901001".
 */
export type Identifier = { kind: "doi"; doi: string } | { kind: "arxiv"; id: string };

const DOI = /^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)?(10\.\d{4,9}\/\S+)$/i;
const ARXIV_NEW = /^(?:arxiv:\s*|https?:\/\/(?:www\.)?arxiv\.org\/(?:abs|pdf)\/)?(\d{4}\.\d{4,5})(?:v\d+)?(?:\.pdf)?$/i;
const ARXIV_OLD = /^(?:arxiv:\s*|https?:\/\/(?:www\.)?arxiv\.org\/(?:abs|pdf)\/)?([a-z-]+(?:\.[a-z]{2})?\/\d{7})(?:v\d+)?(?:\.pdf)?$/i;
const ARXIV_DOI = /^10\.48550\/arxiv\.(.+)$/i;

/** The identifier the whole of `text` is (spaces around it ignored), or null when it is ordinary search words. */
export function identifierIn(text: string): Identifier | null {
  const typed = text.trim().replace(/[.,;]+$/, "");
  const doi = DOI.exec(typed);
  if (doi) {
    const arxiv = ARXIV_DOI.exec(doi[1]);
    return arxiv ? { kind: "arxiv", id: arxiv[1].replace(/v\d+$/i, "").toLowerCase() } : { kind: "doi", doi: doi[1].toLowerCase() };
  }
  const arxiv = ARXIV_NEW.exec(typed) ?? (/^arxiv:|arxiv\.org/i.test(typed) ? ARXIV_OLD.exec(typed) : null);
  return arxiv ? { kind: "arxiv", id: arxiv[1].toLowerCase() } : null;
}

/** The words to send the server's full-text search for this identifier: the bare DOI or arXiv id, as printed on a page. */
export function printedForm(id: Identifier): string {
  return id.kind === "doi" ? id.doi : id.id;
}

/** Whether a paper's stored DOI is this identifier (an arXiv id matches its DataCite DOI, 10.48550/arXiv.<id>). */
export function isIdentified(doi: string | null, id: Identifier): boolean {
  if (!doi) return false;
  const stored = doi.trim().toLowerCase();
  return id.kind === "doi" ? stored === id.doi : stored === `10.48550/arxiv.${id.id}`;
}

/** Whether a page's snippet prints this identifier (the arXiv stamp on a first page, a "DOI:" line). */
export function printsIdentifier(snippet: string, id: Identifier): boolean {
  return snippet.replace(/[[\]]/g, "").toLowerCase().includes(printedForm(id));
}
