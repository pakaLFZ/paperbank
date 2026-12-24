import type { Folder, LinksMap, Paper, PaperLink } from "../../api";

/** A paper on the map. d3-force moves x, y; fx, fy hold it where it was put. */
export type Dot = {
  id: string;
  name: string;
  radius: number;
  /** How much of the library cites it: what the radius is when sizes tell that, and whose name comes first. */
  weight: number;
  /** Which group it belongs to, as a place in Graph.groups; -1: none. */
  group: number;
  year: number | null;
  /** Where a person or an agent put it. */
  place: { x: number; y: number } | null;
  x: number;
  y: number;
  vx: number;
  vy: number;
  fx?: number | null;
  fy?: number | null;
  index?: number;
};

export type Line = { source: Dot; target: Dot; link: PaperLink };

/** Papers drawn in one colour (`tone` 1 to 8, or 0: grey) under one name. */
export type Group = { key: string; label: string; tone: number; dots: Dot[] };

export type Graph = { dots: Dot[]; lines: Line[]; groups: Group[]; byId: Map<string, Dot>; near: Map<string, Set<string>>; around: string | null };

const TONES = 8;
/* The radius of every paper when sizes tell nothing. */
const ONE_SIZE = 4.6;
/* Without this many papers on the map a group's name would stand over empty ground. */
const LEAST_GROUP = 3;

function every(folder: Folder): string[] {
  return [...folder.papers, ...folder.folders.flatMap(every)];
}

/** The groups the map is coloured by, the largest first. */
export function grouping(by: "clusters" | "folders" | "none", map: LinksMap, folders: Folder[]): { key: string; label: string; papers: string[] }[] {
  if (by === "none") return [];
  const found = by === "clusters" ? map.clusters : folders.map((folder) => ({ key: folder.key, label: folder.label, papers: every(folder) }));
  return [...found].sort((a, b) => b.papers.length - a.papers.length);
}

/** The colour of each group: the largest have one of their own, dealt by a paper they hold and not by size, so a group that grows past another does not trade colours with it. */
export function tones(groups: { papers: string[] }[]): number[] {
  const first = (group: { papers: string[] }) => group.papers.reduce((a, b) => (b < a ? b : a), "~");
  const coloured = groups.slice(0, TONES).map(first).sort();
  return groups.map((group, n) => (n < TONES ? coloured.indexOf(first(group)) + 1 : 0));
}

/** Two numbers from 0 to 1 that a paper always has, so the same library starts from the same places. */
function scatter(id: string): [number, number] {
  return [Number.parseInt(id.slice(0, 6), 16) / 0xffffff || 0, Number.parseInt(id.slice(6, 12), 16) / 0xffffff || 0];
}

/** Where a paper starts: where it stood, beside a paper it is linked to, or in its group's part of a ring. */
function start(id: string, group: number, groups: number, stood: Map<string, { x: number; y: number }>, near: Iterable<string>): { x: number; y: number } {
  const was = stood.get(id);
  if (was) return was;
  const [a, b] = scatter(id);
  for (const other of near) {
    const at = stood.get(other);
    if (at) return { x: at.x + (a - 0.5) * 60, y: at.y + (b - 0.5) * 60 };
  }
  const turn = group < 0 ? a * 2 * Math.PI : (group / Math.max(1, groups)) * 2 * Math.PI;
  const out = group < 0 ? 420 : 320;
  return { x: Math.cos(turn) * out + (a - 0.5) * 200, y: Math.sin(turn) * out + (b - 0.5) * 200 };
}

/** Everything drawn: the linked papers (all of them with `unlinked`), or only `around`, in the middle, and the papers it is linked to, wherever they were put on the whole map. `selected` is always there. */
export function build({ map, papers, groups, unlinked, sized, selected, around, stood }: {
  map: LinksMap;
  papers: Map<string, Paper>;
  groups: { key: string; label: string; papers: string[] }[];
  unlinked: boolean;
  sized: boolean;
  selected: string | null;
  around: string | null;
  stood: Map<string, { x: number; y: number }>;
}): Graph {
  let links = map.links.filter((link) => papers.has(link.from) && papers.has(link.to));
  const cited = new Map<string, number>();
  const near = new Map<string, Set<string>>();
  const join = (a: string, b: string) => near.set(a, (near.get(a) ?? new Set()).add(b));
  for (const link of links) {
    cited.set(link.to, (cited.get(link.to) ?? 0) + 1);
    join(link.from, link.to);
    join(link.to, link.from);
  }
  let shown = new Set(near.keys());
  if (around) {
    shown = new Set([around, ...(near.get(around) ?? [])]);
    links = links.filter((link) => shown.has(link.from) && shown.has(link.to));
  } else if (unlinked) for (const id of papers.keys()) if (papers.get(id)?.kind !== "supporting-information") shown.add(id);
  if (selected && papers.has(selected)) shown.add(selected);

  const toned = tones(groups);
  const groupOf = new Map<string, number>();
  groups.forEach((group, n) => group.papers.forEach((id) => groupOf.set(id, n)));
  const dots: Dot[] = [];
  const byId = new Map<string, Dot>();
  for (const id of [...shown].sort()) {
    const paper = papers.get(id)!;
    const group = groupOf.get(id) ?? -1;
    const place = around ? (id === around ? [0, 0] : null) : map.places[id];
    const put = place ? { x: place[0], y: place[1] } : null;
    const at = put ?? start(id, group, groups.length, stood, near.get(id) ?? []);
    const weight = 2.6 + 1.45 * Math.sqrt(cited.get(id) ?? 0);
    const dot: Dot = {
      id,
      name: paper.label,
      radius: sized ? weight : ONE_SIZE,
      weight,
      group,
      year: paper.year,
      place: put,
      ...at,
      vx: 0,
      vy: 0,
    };
    dots.push(dot);
    byId.set(id, dot);
  }
  return {
    dots,
    lines: links.map((link) => ({ source: byId.get(link.from)!, target: byId.get(link.to)!, link })),
    groups: groups.map((group, n) => {
      const inside = dots.filter((dot) => dot.group === n);
      return { key: group.key, label: inside.length >= LEAST_GROUP ? group.label : "", tone: toned[n], dots: inside };
    }),
    byId,
    near,
    around,
  };
}

/** Where each year stands from left to right, and how wide it is: a year with many papers has more room. */
export function yearPlaces(dots: Dot[]): Map<number, { x: number; room: number }> {
  const held = new Map<number, number>();
  for (const dot of dots) if (dot.year) held.set(dot.year, (held.get(dot.year) ?? 0) + 1);
  const years = [...held.keys()].sort((a, b) => a - b);
  const out = new Map<number, { x: number; room: number }>();
  let x = 0;
  let last: number | null = null;
  for (const year of years) {
    const room = 16 + 11 * Math.sqrt(held.get(year)!);
    x += room / 2 + (last === null ? 0 : Math.min(3, year - last - 1) * 10);
    out.set(year, { x, room });
    x += room / 2;
    last = year;
  }
  for (const at of out.values()) at.x -= x / 2;
  return out;
}

/** Where a paper stands across when the map is ordered by year: always within its own year, papers without one left of all. */
export function yearPlace(dot: Dot, years: Map<number, { x: number; room: number }>): number {
  const at = dot.year ? years.get(dot.year) : undefined;
  if (at) return at.x + (scatter(dot.id)[0] - 0.5) * at.room * 0.7;
  const first = years.values().next().value;
  return first ? first.x - first.room / 2 - 60 : 0;
}

/** Papers matching every word typed, in title, authors or year; those whose title or name begins with it first. */
export function matching(papers: Iterable<Paper>, typed: string, most = 40): Paper[] {
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const found: { paper: Paper; rank: number }[] = [];
  for (const paper of papers) {
    const text = `${paper.title} ${paper.authors ?? ""} ${paper.year ?? ""}`.toLowerCase();
    if (!words.every((word) => text.includes(word))) continue;
    const leads = paper.title.toLowerCase().startsWith(words[0]) || paper.label.toLowerCase().startsWith(words[0]);
    found.push({ paper, rank: leads ? 0 : 1 });
  }
  return found.sort((a, b) => a.rank - b.rank || (b.paper.year ?? 0) - (a.paper.year ?? 0)).slice(0, most).map((each) => each.paper);
}
