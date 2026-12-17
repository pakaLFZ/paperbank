/*
 * Where an invitation the reader followed points. The invitation card puts the spot here and, for another paper, opens that paper; the reader page of the spot's paper takes it, scrolls to it and lights the words up for a moment.
 */
export type Spot = { paper: string; page: number; rects: number[][]; at: number };

let waiting: Spot | null = null;
const listeners = new Set<() => void>();

export function lookAt(spot: Spot): void {
  waiting = spot;
  for (const listener of listeners) listener();
}

/** The spot waiting for this paper, taken so it is shown once. */
export function takeSpot(paper: string): Spot | null {
  if (!waiting || waiting.paper !== paper) return null;
  const spot = waiting;
  waiting = null;
  return spot;
}

export function onSpot(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
