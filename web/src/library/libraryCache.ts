import type { PageHit, Paper } from "../api";
import { keepTitles } from "../reader/paperTitles";

export type Found = { papers: Paper[]; pages: PageHit[] };

const KEPT = 24;
const cache = new Map<string, Found>();

/**
 * The Library's last answers, by search words, kept for the page's life: going back to the Library from a paper shows
 * the list at once, with no spinner, while a fresh answer is asked for in the background and replaces it.
 */
export function cached(q: string): Found | null {
  return cache.get(q) ?? null;
}

export function remember(q: string, found: Found): void {
  cache.delete(q);
  cache.set(q, found);
  keepTitles(found.papers);
  while (cache.size > KEPT) cache.delete(cache.keys().next().value as string);
}

/** A change made on the page (rename, pin, delete) applied to every kept answer, so none shows the old state. */
export function amend(change: (found: Found) => Found): void {
  for (const [q, found] of cache) cache.set(q, change(found));
}
