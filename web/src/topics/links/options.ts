import { kept } from "../../settings/registry";

/** How the Links map is drawn and how its springs pull (spec/library/links-map.md). Lengths are in map units: one is a pixel at 100 %. */
export type Options = {
  group: "clusters" | "folders" | "none";
  arrows: boolean;
  curved: boolean;
  unlinked: boolean;
  /** A paper cited by more of the library is a larger dot. */
  sized: boolean;
  byYear: boolean;
  names: number;
  dots: number;
  lines: number;
  length: number;
  longest: number;
  pull: number;
  apart: number;
  together: number;
  gather: number;
};

/** At this end of its slider "Longest link" sets no limit. */
export const NO_LIMIT = 600;

export const DEFAULTS: Options = {
  group: "clusters",
  arrows: false,
  curved: false,
  unlinked: false,
  sized: true,
  byYear: false,
  names: 0.5,
  dots: 1,
  lines: 1,
  length: 60,
  longest: NO_LIMIT,
  pull: 0.5,
  apart: 0.55,
  together: 0.45,
  gather: 0.4,
};

type Slider = { key: { [K in keyof Options]: Options[K] extends number ? K : never }[keyof Options]; label: string; min: number; max: number; step: number };

export const LOOK: Slider[] = [
  { key: "names", label: "Names", min: 0, max: 1, step: 0.05 },
  { key: "dots", label: "Dots", min: 0.4, max: 2.5, step: 0.1 },
  { key: "lines", label: "Lines", min: 0.4, max: 3, step: 0.1 },
];

export const FORCES: Slider[] = [
  { key: "length", label: "Link length", min: 20, max: 240, step: 5 },
  { key: "longest", label: "Longest link", min: 60, max: NO_LIMIT, step: 10 },
  { key: "pull", label: "Link pull", min: 0, max: 1, step: 0.05 },
  { key: "apart", label: "Push apart", min: 0, max: 1, step: 0.05 },
  { key: "together", label: "Hold together", min: 0, max: 1, step: 0.05 },
  { key: "gather", label: "Gather clusters", min: 0, max: 1, step: 0.05 },
];

/** The kept choices over the built-in ones; anything not of the right kind or outside its slider is dropped. */
export function read(text: string | null): Options {
  const out = { ...DEFAULTS };
  let given: Record<string, unknown> = {};
  try {
    given = (JSON.parse(text ?? "{}") ?? {}) as Record<string, unknown>;
  } catch {
    return out;
  }
  for (const key of ["arrows", "curved", "unlinked", "sized", "byYear"] as const) if (typeof given[key] === "boolean") out[key] = given[key];
  if (given.group === "folders" || given.group === "none") out.group = given.group;
  for (const { key, min, max } of [...LOOK, ...FORCES]) {
    const value = given[key];
    if (typeof value === "number" && value >= min && value <= max) out[key] = value;
  }
  return out;
}

export function differing(options: Options): Partial<Options> {
  return Object.fromEntries(Object.entries(options).filter(([key, value]) => value !== DEFAULTS[key as keyof Options]));
}

export function load(): Options {
  try {
    return read(localStorage.getItem(kept.linksOptions.key));
  } catch {
    return { ...DEFAULTS };
  }
}

export function save(options: Options): void {
  try {
    const own = differing(options);
    if (Object.keys(own).length) localStorage.setItem(kept.linksOptions.key, JSON.stringify(own));
    else localStorage.removeItem(kept.linksOptions.key);
  } catch {
    /* a private window keeps nothing */
  }
}
