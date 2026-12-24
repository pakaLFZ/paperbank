import type { Dot, Graph, Line } from "./graph";
import type { Options } from "./options";

export type Camera = { x: number; y: number; k: number };

/** The colours of the theme, read from styles.css; `tones[0]` is the grey of papers in no coloured group. */
export type Inks = { canvas: string; ink: string; muted: string; faint: string; tones: string[]; font: string };

export function inks(element: Element): Inks {
  const style = getComputedStyle(element);
  const ink = (name: string) => style.getPropertyValue(name).trim();
  return {
    canvas: ink("--color-canvas"),
    ink: ink("--color-ink"),
    muted: ink("--color-ink-muted"),
    faint: ink("--color-ink-faint"),
    tones: Array.from({ length: 9 }, (_, n) => ink(`--tone-${n}`)),
    font: style.fontFamily,
  };
}

export type Scene = {
  graph: Graph;
  options: Options;
  camera: Camera;
  size: { w: number; h: number };
  inks: Inks;
  /** The papers that stay bright: the lit one and those it is linked to, or a group. Empty: all. */
  bright: Set<Dot>;
  /** The paper whose links are drawn out. */
  lit: Dot | null;
  selected: Dot | null;
  /** 0: nothing faded; 1: all but `bright` faded. */
  fade: number;
  /** How far a paper has appeared, from 0 to 1. */
  shown: (dot: Dot) => number;
  /** The same for the groups' names and grounds, as the map first appears. */
  arrived: number;
  /** How far each name has come in, from 0 to 1. */
  names: Map<Dot, number>;
  /** Only one paper and its links are shown, so no place is one the reader chose. */
  around: boolean;
  years: Map<number, { x: number }> | null;
};

const TURN = 2 * Math.PI;
const SHADES = 4;

/** A paper's radius on the screen: it grows more slowly than the map, so far out it stays a dot and close by it does not cover its neighbours. */
export function screenRadius(dot: Dot, options: Options, k: number): number {
  return Math.max(1.4, dot.radius * options.dots * k ** 0.75);
}

/* How far a curved link bows out, as a part of its length. */
const BOW = 0.13;

/** The point a link bows towards; the middle of a straight one. */
function bend(scene: Scene, ax: number, ay: number, bx: number, by: number): [number, number] {
  const bow = scene.options.curved ? BOW : 0;
  return [(ax + bx) / 2 - (by - ay) * bow, (ay + by) / 2 + (bx - ax) * bow];
}

function strokeLines(context: CanvasRenderingContext2D, scene: Scene, lines: Line[]): void {
  const { x, y, k } = scene.camera;
  context.beginPath();
  for (const { source, target } of lines) {
    const ax = source.x * k + x;
    const ay = source.y * k + y;
    const bx = target.x * k + x;
    const by = target.y * k + y;
    context.moveTo(ax, ay);
    if (scene.options.curved) context.quadraticCurveTo(...bend(scene, ax, ay, bx, by), bx, by);
    else context.lineTo(bx, by);
  }
  context.stroke();
}

/** Arrow heads at the papers that are cited, along the line's end, all in one fill. */
function fillHeads(context: CanvasRenderingContext2D, scene: Scene, lines: Line[], head: number): void {
  const { x, y, k } = scene.camera;
  context.beginPath();
  for (const { source, target } of lines) {
    const bx = target.x * k + x;
    const by = target.y * k + y;
    const [cx, cy] = bend(scene, source.x * k + x, source.y * k + y, bx, by);
    const length = Math.hypot(bx - cx, by - cy);
    const gap = screenRadius(target, scene.options, k) + 2;
    if (length < gap + head) continue;
    const ux = (bx - cx) / length;
    const uy = (by - cy) / length;
    const tipX = bx - ux * gap;
    const tipY = by - uy * gap;
    context.moveTo(tipX, tipY);
    context.lineTo(tipX - ux * head - uy * head * 0.38, tipY - uy * head + ux * head * 0.38);
    context.lineTo(tipX - ux * head + uy * head * 0.38, tipY - uy * head - ux * head * 0.38);
    context.closePath();
  }
  context.fill();
}

function toneOf(scene: Scene, dot: Dot): string {
  return scene.inks.tones[dot.group < 0 ? 0 : scene.graph.groups[dot.group].tone];
}

/** Every link as a hairline: in its group's colour where both ends are of one group, else grey. The lit paper's links are in its own colour. */
function drawLines(context: CanvasRenderingContext2D, scene: Scene): void {
  const { graph, options, camera, lit } = scene;
  const quiet = 1 - 0.75 * fade(scene);
  const batches = new Map<string, Line[]>();
  const strong: Line[] = [];
  for (const line of graph.lines) {
    if (lit && (line.source === lit || line.target === lit)) {
      strong.push(line);
      continue;
    }
    const tone = line.source.group === line.target.group && line.source.group >= 0 ? graph.groups[line.source.group].tone : 0;
    /* A link comes in with the later of its two papers; in a few steps, so links still go in few strokes. */
    const shown = Math.floor(Math.min(scene.shown(line.source), scene.shown(line.target)) * SHADES);
    if (!shown) continue;
    const key = `${tone}|${shown}${line.link.by === "hand" ? "-" : ""}`;
    const batch = batches.get(key);
    if (batch) batch.push(line);
    else batches.set(key, [line]);
  }
  const width = 0.8 * options.lines * Math.min(1.5, Math.max(0.75, camera.k ** 0.5));
  context.lineCap = "round";
  for (const [key, lines] of batches) {
    const [tone, shown] = key.split("|").map((part) => Number.parseInt(part, 10));
    const ink = scene.inks.tones[tone];
    context.globalAlpha = (tone ? 0.3 : 0.24) * quiet * (shown / SHADES);
    context.lineWidth = width;
    context.strokeStyle = ink;
    context.setLineDash(key.endsWith("-") ? [4, 4] : []);
    strokeLines(context, scene, lines);
    if (!options.arrows) continue;
    context.globalAlpha *= 1.8;
    context.fillStyle = ink;
    fillHeads(context, scene, lines, 3.5 + 1.5 * width);
  }
  if (lit) {
    context.globalAlpha = 0.3 + 0.35 * fade(scene);
    context.strokeStyle = context.fillStyle = toneOf(scene, lit);
    context.lineWidth = width * 1.25;
    context.setLineDash([]);
    strokeLines(context, scene, strong.filter((line) => line.link.by !== "hand"));
    context.setLineDash([4, 4]);
    strokeLines(context, scene, strong.filter((line) => line.link.by === "hand"));
    context.globalAlpha = 0.3 + 0.6 * fade(scene);
    fillHeads(context, scene, strong, 4.5 + 1.2 * width);
  }
  context.setLineDash([]);
  context.globalAlpha = 1;
}

function disc(context: CanvasRenderingContext2D, x: number, y: number, radius: number, ink: string, strength: number): void {
  context.globalAlpha = strength;
  context.fillStyle = ink;
  context.beginPath();
  context.arc(x, y, radius, 0, TURN);
  context.fill();
}

function ring(context: CanvasRenderingContext2D, x: number, y: number, radius: number, width: number, ink: string, strength: number): void {
  context.globalAlpha = strength;
  context.strokeStyle = ink;
  context.lineWidth = width;
  context.beginPath();
  context.arc(x, y, radius, 0, TURN);
  context.stroke();
}

function drawDots(context: CanvasRenderingContext2D, scene: Scene): void {
  const { graph, options, camera, bright, size } = scene;
  for (const dot of graph.dots) {
    const x = dot.x * camera.k + camera.x;
    const y = dot.y * camera.k + camera.y;
    const shown = scene.shown(dot);
    if (!shown) continue;
    const radius = screenRadius(dot, options, camera.k) * (0.3 + 0.7 * shown);
    if (x < -radius - 10 || y < -radius - 10 || x > size.w + radius + 10 || y > size.h + radius + 10) continue;
    const strength = shown * (bright.size && !bright.has(dot) ? 1 - 0.8 * fade(scene) : 1);
    const ink = toneOf(scene, dot);
    if (dot === scene.selected || dot === scene.lit) disc(context, x, y, radius + 7, ink, 0.18);
    /* A rim of the ground keeps dots that touch apart, and the lines from running into them. */
    disc(context, x, y, radius + 1, scene.inks.canvas, shown);
    disc(context, x, y, radius, ink, strength);
    if (dot.place && !scene.around) ring(context, x, y, radius + 3, 1, ink, 0.7 * strength);
    if (dot === scene.selected) ring(context, x, y, radius + 7, 1.25, ink, 0.9);
  }
  context.globalAlpha = 1;
}

/** Words on the map, with a thin rim of the ground so they read over dots and lines. */
function word(context: CanvasRenderingContext2D, scene: Scene, text: string, x: number, y: number, ink: string): void {
  context.strokeStyle = scene.inks.canvas;
  context.lineWidth = 3;
  context.lineJoin = "round";
  context.strokeText(text, x, y);
  context.fillStyle = ink;
  context.fillText(text, x, y);
}

export const NAME_PX = 11;
export const GROUP_PX = 12.5;

function drawNames(context: CanvasRenderingContext2D, scene: Scene): void {
  const { options, camera, bright, inks: ink } = scene;
  context.textAlign = "center";
  context.textBaseline = "top";
  for (const [dot, shown] of scene.names) {
    const own = dot === scene.lit || dot === scene.selected;
    context.font = `${own ? 600 : 400} ${NAME_PX}px ${ink.font}`;
    context.globalAlpha = shown * scene.shown(dot) * (bright.size && !bright.has(dot) ? 1 - fade(scene) : 1);
    if (context.globalAlpha < 0.02) continue;
    word(context, scene, dot.name, dot.x * camera.k + camera.x, dot.y * camera.k + camera.y + screenRadius(dot, options, camera.k) + (own ? 10 : 4), own ? ink.ink : ink.muted);
  }
  context.globalAlpha = 1;
}

/** The value a part of the way through a sorted list. */
function through(sorted: number[], part: number): number {
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * part))];
}

type Standing = { key: string; label: string; x: number; y: number; w: number };

/** Where each group's name stands: over the top of its papers, clear of them, and moved up from any name already there. */
export function groupNames(context: CanvasRenderingContext2D, scene: Scene): Standing[] {
  const out: Standing[] = [];
  const { k, x: dx, y: dy } = scene.camera;
  context.font = `600 ${GROUP_PX}px ${scene.inks.font}`;
  for (const { key, label, dots } of scene.graph.groups) {
    if (!label) continue;
    const x = through(dots.map((dot) => dot.x).sort((a, b) => a - b), 0.5) * k + dx;
    let y = through(dots.map((dot) => dot.y).sort((a, b) => a - b), 0.04) * k + dy - 16;
    const w = context.measureText(label).width;
    for (let tries = 0; tries < 8; tries += 1) {
      const over = out.find((other) => Math.abs(other.x - x) < (other.w + w) / 2 + 10 && Math.abs(other.y - y) < GROUP_PX + 5);
      if (!over) break;
      y = over.y - GROUP_PX - 6;
    }
    out.push({ key, label, x, y, w });
  }
  return out;
}

/** A breath of each group's colour on the ground under it, strongest in its middle. */
function drawGrounds(context: CanvasRenderingContext2D, scene: Scene): void {
  if (scene.years || scene.around) return;
  const { k, x: dx, y: dy } = scene.camera;
  for (const { tone, dots } of scene.graph.groups) {
    if (!tone || dots.length < 4) continue;
    const mx = through(dots.map((dot) => dot.x).sort((a, b) => a - b), 0.5);
    const my = through(dots.map((dot) => dot.y).sort((a, b) => a - b), 0.5);
    const reach = through(dots.map((dot) => Math.hypot(dot.x - mx, dot.y - my)).sort((a, b) => a - b), 0.8) * 1.5 + 30;
    const [x, y, radius] = [mx * k + dx, my * k + dy, reach * k];
    const ground = context.createRadialGradient(x, y, 0, x, y, radius);
    ground.addColorStop(0, scene.inks.tones[tone]);
    ground.addColorStop(1, `${scene.inks.tones[tone]}00`);
    context.globalAlpha = 0.11 * scene.arrived * (1 - 0.7 * fade(scene));
    context.fillStyle = ground;
    context.beginPath();
    context.arc(x, y, radius, 0, TURN);
    context.fill();
  }
  context.globalAlpha = 1;
}

function drawGroups(context: CanvasRenderingContext2D, scene: Scene): void {
  /* Close by, the papers' own names take over. */
  const near = Math.max(0, Math.min(1, (2.4 - scene.camera.k) / 0.8));
  const strength = near * scene.arrived * (1 - 0.7 * fade(scene));
  if (strength < 0.02 || scene.around) return;
  const names = groupNames(context, scene);
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.globalAlpha = strength;
  for (const { label, x, y } of names) word(context, scene, label, x, y, scene.inks.muted);
  context.globalAlpha = 1;
}

function fade(scene: Scene): number {
  return scene.lit || scene.bright.size ? scene.fade : 0;
}

function drawYears(context: CanvasRenderingContext2D, scene: Scene): void {
  if (!scene.years) return;
  const { camera, size, inks: ink } = scene;
  context.font = `400 ${NAME_PX}px ${ink.font}`;
  context.textAlign = "center";
  context.textBaseline = "bottom";
  let last = -Infinity;
  for (const [year, at] of scene.years) {
    const x = at.x * camera.k + camera.x;
    if (x < 0 || x > size.w || x - last < 40) continue;
    last = x;
    context.globalAlpha = 0.07;
    context.fillStyle = ink.ink;
    context.fillRect(Math.round(x), 0, 1, size.h - 26);
    context.globalAlpha = 1;
    word(context, scene, String(year), x, size.h - 8, ink.faint);
  }
}

export function paint(context: CanvasRenderingContext2D, scene: Scene, ratio: number): void {
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.clearRect(0, 0, scene.size.w, scene.size.h);
  drawGrounds(context, scene);
  drawYears(context, scene);
  drawLines(context, scene);
  drawDots(context, scene);
  drawGroups(context, scene);
  drawNames(context, scene);
}
