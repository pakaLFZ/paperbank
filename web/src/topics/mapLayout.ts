import type { Folder, Paper } from "../api";
import { paperKey } from "./model";

export type MapNode = {
  key: string;
  kind: "root" | "folder" | "paper";
  label: string;
  paper: string | null;
  depth: number;
  side: 1 | -1;
  x: number;
  y: number;
  w: number;
  h: number;
  open: boolean;
  path: string[];
};

export type MapLink = { key: string; x1: number; y1: number; x2: number; y2: number; side: 1 | -1 };

export type Measure = (text: string, kind: "root" | "top" | "sub" | "paper") => number;

const GAP = 52;
const SIBLING_GAP = 6;
const TOP_GAP = 14;
const HEIGHT = { root: 40, top: 34, sub: 28, paper: 24 };
const MAX_TEXT = { root: 200, top: 220, sub: 200, paper: 300 };
const PAD = { root: 36, top: 28, sub: 22, paper: 16 };

type Item = { key: string; kind: "top" | "sub" | "paper"; label: string; paper: string | null; children: Item[] };

function item(folder: Folder, depth: number, papers: Map<string, Paper>): Item {
  const children: Item[] = [];
  for (const inner of folder.folders) children.push(item(inner, depth + 1, papers));
  for (const id of folder.papers) {
    children.push({ key: paperKey(folder.key, id), kind: "paper", label: papers.get(id)?.title || id.slice(0, 12), paper: id, children: [] });
  }
  return { key: folder.key, kind: depth === 1 ? "top" : "sub", label: folder.label, paper: null, children };
}

/** Where each top folder stands: its side, and its turn from the top there. */
export type Places = Map<string, { side: 1 | -1; turn: number }>;

/** A folder keeps its place for the visit, whatever is opened or edited; a new one goes last on the side with fewer, right first, so a fresh map is dealt right and left in turn. */
export function deal(folders: Folder[], places: Places): void {
  let right = folders.filter((folder) => places.get(folder.key)?.side === 1).length;
  let left = folders.filter((folder) => places.get(folder.key)?.side === -1).length;
  let turn = 0;
  for (const place of places.values()) turn = Math.max(turn, place.turn + 1);
  for (const folder of folders) {
    if (places.has(folder.key)) continue;
    const side = right <= left ? 1 : -1;
    places.set(folder.key, { side, turn: turn++ });
    if (side === 1) right++;
    else left++;
  }
}

/** A two-sided mind map: Library in the middle, top folders in their places, open folders fanning out their children. */
export function layout(folders: Folder[], papers: Map<string, Paper>, open: Set<string>, measure: Measure, places: Places) {
  const nodes: MapNode[] = [];
  const links: MapLink[] = [];
  const width = (it: { label: string; kind: Item["kind"] | "root" }) => Math.min(measure(it.label, it.kind), MAX_TEXT[it.kind]) + PAD[it.kind];
  const height = (it: Item): number => {
    const own = HEIGHT[it.kind];
    if (!open.has(it.key) || !it.children.length) return own;
    let sum = 0;
    for (const child of it.children) sum += height(child);
    return Math.max(own, sum + SIBLING_GAP * (it.children.length - 1));
  };
  const place = (it: Item, side: 1 | -1, inner: number, y: number, depth: number, path: string[]) => {
    const w = width(it);
    const isOpen = open.has(it.key) && it.children.length > 0;
    nodes.push({ key: it.key, kind: it.kind === "paper" ? "paper" : "folder", label: it.label, paper: it.paper, depth, side, x: inner, y, w, h: HEIGHT[it.kind], open: isOpen, path });
    if (!isOpen) return;
    const outer = inner + side * w;
    let total = -SIBLING_GAP;
    for (const child of it.children) total += height(child) + SIBLING_GAP;
    let top = y - total / 2;
    for (const child of it.children) {
      const h = height(child);
      const childInner = outer + side * GAP;
      links.push({ key: child.key, x1: outer, y1: y, x2: childInner, y2: top + h / 2, side });
      place(child, side, childInner, top + h / 2, depth + 1, [...path, it.key]);
      top += h + SIBLING_GAP;
    }
  };

  const rootW = width({ label: "Library", kind: "root" });
  nodes.push({ key: "", kind: "root", label: "Library", paper: null, depth: 0, side: 1, x: -rootW / 2, y: 0, w: rootW, h: HEIGHT.root, open: true, path: [] });
  const turn = (it: Item) => places.get(it.key)?.turn ?? 0;
  deal(folders, places);
  const sides: { items: Item[]; total: number }[] = [{ items: [], total: 0 }, { items: [], total: 0 }];
  const items = folders.map((folder) => item(folder, 1, papers)).sort((a, b) => turn(a) - turn(b));
  for (const it of items) sides[places.get(it.key)?.side === -1 ? 1 : 0].items.push(it);
  sides.forEach((group, index) => {
    const side: 1 | -1 = index === 0 ? 1 : -1;
    group.total = 0;
    for (const it of group.items) group.total += height(it) + TOP_GAP;
    let top = -(group.total - TOP_GAP) / 2;
    for (const it of group.items) {
      const h = height(it);
      const inner = side * (rootW / 2 + GAP * 1.4);
      links.push({ key: it.key, x1: side * (rootW / 2), y1: 0, x2: inner, y2: top + h / 2, side });
      place(it, side, inner, top + h / 2, 1, []);
      top += h + TOP_GAP;
    }
  });
  return { nodes, links };
}

export function box(node: MapNode) {
  const left = node.kind === "root" ? node.x : node.side > 0 ? node.x : node.x - node.w;
  return { left, top: node.y - node.h / 2, right: left + node.w, bottom: node.y + node.h / 2 };
}

export function bounds(nodes: MapNode[]) {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const node of nodes) {
    const b = box(node);
    left = Math.min(left, b.left);
    top = Math.min(top, b.top);
    right = Math.max(right, b.right);
    bottom = Math.max(bottom, b.bottom);
  }
  return { left, top, right, bottom };
}

export function curve(link: MapLink): string {
  const mid = (link.x1 + link.x2) / 2;
  return `M ${link.x1} ${link.y1} C ${mid} ${link.y1}, ${mid} ${link.y2}, ${link.x2} ${link.y2}`;
}
