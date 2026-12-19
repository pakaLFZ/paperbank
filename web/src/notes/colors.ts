import { useEffect, useState } from "react";
import { kept } from "../settings/registry";

/** Plain marker colours; the reader can add any other from the picker, and the last ones used come first. */
export const PALETTE = ["#f5d90a", "#ff9f43", "#ff5a7a", "#b48cff", "#4ba3ff", "#3ccf8e", "#9a9a9a"];
const CURRENT = kept.color.key;
const RECENT = kept.recentColors.key;

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function save(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* a private window keeps no preference */
  }
}

const subscribers = new Set<() => void>();

export function useColors(): { color: string; swatches: string[]; choose: (color: string) => void } {
  const [, tick] = useState(0);
  useEffect(() => {
    const update = () => tick((n) => n + 1);
    subscribers.add(update);
    return () => {
      subscribers.delete(update);
    };
  }, []);
  const color = load(CURRENT, PALETTE[0]);
  const recent = load<string[]>(RECENT, []);
  const swatches = [...PALETTE];
  for (const extra of recent) {
    if (!swatches.includes(extra)) swatches.push(extra);
  }
  const choose = (next: string) => {
    save(CURRENT, next.toLowerCase());
    if (!PALETTE.includes(next.toLowerCase())) {
      save(RECENT, [next.toLowerCase(), ...recent.filter((c) => c !== next.toLowerCase())].slice(0, 4));
    }
    for (const each of subscribers) each();
  };
  return { color, swatches: swatches.slice(0, 11), choose };
}

/** A mark's fill over the page: the colour, thinned so the print reads through. */
export function fill(color: string, strength = 0.42): string {
  return `color-mix(in srgb, ${color} ${Math.round(strength * 100)}%, transparent)`;
}
