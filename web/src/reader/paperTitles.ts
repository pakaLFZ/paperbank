import { kept } from "../settings/registry";
/*
 * The short name and title of papers already seen, kept in this browser (localStorage), so the reader's top row and
 * contents show a paper's title the moment it opens, before the server has answered (a slow tunnel can take seconds).
 * The server's answer replaces it when it comes. A paper's id is the sha256 of its bytes, so one store serves every bank.
 */
export type Title = { label: string; title: string };

const KEY = kept.titles.key;
const KEPT = 600;

function load(): Map<string, Title> {
  try {
    return new Map(Object.entries(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, Title>));
  } catch {
    return new Map();
  }
}

const known = load();
let saving: number | undefined;

/** The kept title of paper `id` (a whole id, or the short prefix an address may carry), or null when it has not been seen in this browser. */
export function titleOf(id: string): Title | null {
  const whole = known.get(id);
  if (whole || !id) return whole ?? null;
  for (const [key, title] of known) if (key.startsWith(id)) return title;
  return null;
}

/** Keep the titles of these papers (newest last, the oldest dropped past KEPT); written once the current task ends. */
export function keepTitles(papers: Iterable<{ id: string; label: string; title: string }>): void {
  for (const paper of papers) {
    known.delete(paper.id);
    known.set(paper.id, { label: paper.label, title: paper.title });
  }
  while (known.size > KEPT) known.delete(known.keys().next().value as string);
  window.clearTimeout(saving);
  saving = window.setTimeout(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(known)));
    } catch {
      /* storage full or refused: the titles stay for this page's life */
    }
  }, 0);
}
