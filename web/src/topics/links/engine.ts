import type { Dot, Graph } from "./graph";
import type { Options } from "./options";
import { GROUP_PX, groupNames, inks, NAME_PX, paint, screenRadius, type Camera, type Inks, type Scene } from "./paint";
import { springs, type Springs } from "./physics";
import { tuning } from "../../settings/registry";

const MARGIN = 48;
/* The groups' names stand over their papers. */
const TOP = 68;
const WIDE = 900;
const LEAST_ZOOM = 0.08;
const MOST_ZOOM = 5;
const GLIDE_MS = 460;
const FADE_MS = 140;
/* How often the names that have room are chosen again while the map moves. */
const NAMES_MS = 160;
/* Steps taken unseen before the first picture, so the map opens in shape and only settles in sight. */
const HEAD_START = 140;
const WARM = 0.3;
const COOL = 0.004;
/* A lit paper with a hundred links names the most cited of them only. */
const MOST_NAMES = 18;

export function still(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function ease(part: number): number {
  return 1 - (1 - part) ** 4;
}

/** The moving picture of the Links map: ticks the springs, glides the camera and paints, and sleeps when nothing changes. React hands it what to show; it knows nothing of the server. */
export class Engine {
  camera: Camera = { x: 0, y: 0, k: 1 };
  size = { w: 0, h: 0 };
  /** The widths open panes cover at the sides; where there is room, the map is framed between them. */
  covered = { left: 0, right: 0 };
  graph: Graph = { dots: [], lines: [], groups: [], byId: new Map(), near: new Map(), around: null };
  private context: CanvasRenderingContext2D;
  private springs: Springs | null = null;
  private options: Options;
  private inks: Inks;
  private lit: Dot | null = null;
  private selected: Dot | null = null;
  private bright = new Set<Dot>();
  private fade = 0;
  private names = new Map<Dot, number>();
  private named = new Set<Dot>();
  private namedAt = 0;
  /** Something moved since the names were chosen. */
  private stale = true;
  private lightOn = false;
  /** Some papers are lit for themselves, so the selected one's links rest. */
  private grouped = false;
  private glide: { from: Camera; to: Camera; at: number } | null = null;
  /** When each paper still appearing starts to. */
  private births = new Map<string, number>();
  private arrived = 0;
  private zoom: { goal: number; px: number; py: number; glideMs: number } | null = null;
  private frame = 0;
  private last = 0;
  private fitted = false;
  /** The view follows the papers as they settle, until the reader moves it. */
  private following = true;
  private held: Dot | null = null;

  constructor(private canvas: HTMLCanvasElement, options: Options) {
    this.context = canvas.getContext("2d")!;
    this.options = options;
    this.inks = inks(canvas);
  }

  destroy(): void {
    cancelAnimationFrame(this.frame);
    this.springs?.simulation.stop();
    this.frame = -1;
  }

  resize(w: number, h: number): void {
    if (!w || !h) return;
    const ratio = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(w * ratio);
    this.canvas.height = Math.round(h * ratio);
    this.camera = { ...this.camera, x: this.camera.x + (w - this.size.w) / 2, y: this.camera.y + (h - this.size.h) / 2 };
    this.size = { w, h };
    if (!this.fitted) this.fit(false);
    this.step(performance.now(), true);
  }

  recolour(): void {
    this.inks = inks(this.canvas);
    this.wake();
  }

  /** Show another graph, or the same one under other options; papers go on from where they stand. */
  show(graph: Graph, options: Options, warm: number): void {
    const lit = this.lit?.id;
    const selected = this.selected?.id;
    const before = this.graph.byId;
    this.springs?.simulation.stop();
    this.graph = graph;
    this.options = options;
    this.names = new Map();
    this.named = new Set();
    this.springs = springs(graph, options);
    const { simulation } = this.springs;
    simulation.alpha(warm);
    if (still()) simulation.tick(Math.ceil(Math.log(COOL / warm) / Math.log(1 - simulation.alphaDecay())));
    else if (warm === 1) simulation.tick(HEAD_START);
    if (still()) simulation.alpha(0);
    this.lit = (lit && graph.byId.get(lit)) || null;
    this.selected = (selected && graph.byId.get(selected)) || null;
    this.light();
    this.arrive(graph.dots.filter((dot) => !before.has(dot.id)), before.size === 0);
    if (warm === 1) this.following = true;
    if (!this.fitted || this.following) this.fit(false);
    this.wake();
  }

  /** Let papers that were not on the map appear in the order they were published; `all`: the groups come in with them. */
  private arrive(dots: Dot[], all: boolean): void {
    this.births.clear();
    if (still() || !dots.length) return;
    const now = performance.now();
    const step = Math.min(tuning.links.appearEachMs, tuning.links.appearAllMs / dots.length);
    dots.sort((a, b) => (a.year ?? 0) - (b.year ?? 0) || a.id.localeCompare(b.id));
    dots.forEach((dot, n) => this.births.set(dot.id, now + n * step));
    if (all) this.arrived = now;
  }

  /** How far a paper has appeared, from 0 to 1. */
  private shown(dot: Dot, now: number): number {
    const born = this.births.get(dot.id);
    if (born === undefined) return 1;
    const part = (now - born) / tuning.links.appearMs;
    if (part >= 1) this.births.delete(dot.id);
    return ease(Math.max(0, Math.min(1, part)));
  }

  /** Where every paper stands, for the next graph to go on from. */
  stood(): Map<string, { x: number; y: number }> {
    return new Map(this.graph.dots.map((dot) => [dot.id, { x: dot.x, y: dot.y }]));
  }

  private light(group?: Set<Dot>): void {
    this.grouped = group !== undefined;
    const middle = this.lit ?? this.selected;
    const bright = group ?? new Set<Dot>();
    if (middle && !group) {
      bright.add(middle);
      for (const id of this.graph.near.get(middle.id) ?? []) {
        const dot = this.graph.byId.get(id);
        if (dot) bright.add(dot);
      }
    }
    if (bright.size) this.bright = bright;
    this.lightOn = bright.size > 0;
    this.namedAt = 0;
    this.wake();
  }

  point(id: string | null): void {
    const dot = (id && this.graph.byId.get(id)) || null;
    if (dot === this.lit) return;
    this.lit = dot;
    this.light();
  }

  select(id: string | null): void {
    this.selected = (id && this.graph.byId.get(id)) || null;
    this.light();
  }

  /** Light some papers without their links; null: none. */
  pointAt(papers: Iterable<string> | null): void {
    const dots = papers && [...papers].flatMap((id) => this.graph.byId.get(id) ?? []);
    this.light(dots?.length ? new Set(dots) : undefined);
  }

  at(px: number, py: number): Dot | null {
    let best: Dot | null = null;
    let least = Infinity;
    for (const dot of this.graph.dots) {
      const away = Math.hypot(dot.x * this.camera.k + this.camera.x - px, dot.y * this.camera.k + this.camera.y - py) - screenRadius(dot, this.options, this.camera.k);
      if (away < Math.min(6, least)) {
        best = dot;
        least = away;
      }
    }
    return best;
  }

  /** The screen point just under a paper, for its card and its menu. */
  under(dot: Dot): { x: number; y: number } {
    return { x: dot.x * this.camera.k + this.camera.x, y: dot.y * this.camera.k + this.camera.y + screenRadius(dot, this.options, this.camera.k) };
  }

  panBy(dx: number, dy: number): void {
    this.following = false;
    this.glide = null;
    this.camera = { ...this.camera, x: this.camera.x + dx, y: this.camera.y + dy };
    this.wake();
  }

  /** Zoom by a factor about a point on the screen. The map glides there: steps that follow each other add up into one movement. */
  zoomAt(px: number, py: number, factor: number, glideMs = tuning.links.glideMs): void {
    this.following = false;
    this.glide = null;
    const goal = Math.max(LEAST_ZOOM, Math.min(MOST_ZOOM, (this.zoom?.goal ?? this.camera.k) * factor));
    this.zoom = { goal, px, py, glideMs: still() ? 0 : glideMs };
    this.wake();
  }

  /** One frame of the way to the zoom's goal: the same part of what is left, whatever the frame rate. */
  private zoomOn(passed: number): void {
    const { goal, px, py, glideMs } = this.zoom!;
    const left = Math.log(goal / this.camera.k);
    const part = glideMs > 0 ? 1 - Math.exp(-Math.max(4, passed) / glideMs) : 1;
    const k = Math.abs(left) < 0.002 ? goal : this.camera.k * Math.exp(left * part);
    const ratio = k / this.camera.k;
    this.camera = { k, x: px - (px - this.camera.x) * ratio, y: py - (py - this.camera.y) * ratio };
    if (k === goal) this.zoom = null;
  }

  /** Frame the whole map, or these papers. */
  fit(animate: boolean, only?: Iterable<string>): void {
    const dots = only ? [...only].flatMap((id) => this.graph.byId.get(id) ?? []) : this.graph.dots;
    if (!dots.length || !this.size.w) return;
    const { left, right } = this.size.w > WIDE ? this.covered : { left: 0, right: 0 };
    const w = this.size.w - left - right;
    const xs = dots.map((dot) => dot.x);
    const ys = dots.map((dot) => dot.y);
    const [l, r, t, b] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const k = Math.max(LEAST_ZOOM, Math.min(only || this.graph.around ? 1.8 : 1.4, (w - 2 * MARGIN) / Math.max(1, r - l), (this.size.h - MARGIN - TOP) / Math.max(1, b - t)));
    this.fitted = true;
    if (only) this.following = false;
    this.moveTo({ k, x: left + w / 2 - ((l + r) / 2) * k, y: (this.size.h + TOP - MARGIN) / 2 - ((t + b) / 2) * k }, animate);
  }

  private moveTo(to: Camera, animate: boolean): void {
    this.zoom = null;
    if (animate && !still()) this.glide = { from: this.camera, to, at: performance.now() };
    else {
      this.glide = null;
      this.camera = to;
    }
    this.namedAt = 0;
    this.wake();
  }

  /** Take hold of a paper; the papers it is linked to follow. */
  hold(dot: Dot, px: number, py: number): void {
    this.held = dot;
    this.following = false;
    dot.fx = (px - this.camera.x) / this.camera.k;
    dot.fy = (py - this.camera.y) / this.camera.k;
    if (still()) {
      dot.x = dot.fx;
      dot.y = dot.fy;
    } else this.springs?.simulation.alphaTarget(WARM).alpha(Math.max(WARM, this.springs.simulation.alpha()));
    this.wake();
  }

  /** Let go of it; it stays there. Returns where: ordered by year, a paper keeps its place across. Among one paper's links only, where it lies is of no account on the whole map: null. */
  drop(): { id: string; at: [number, number] } | null {
    const dot = this.held;
    if (!dot) return null;
    this.held = null;
    this.springs?.simulation.alphaTarget(0);
    if (this.graph.around) return null;
    const x = this.springs?.years ? (dot.place?.x ?? dot.x) : dot.fx!;
    dot.place = { x, y: dot.fy! };
    if (this.springs?.years) dot.fx = null;
    this.wake();
    return { id: dot.id, at: [Math.round(x * 10) / 10, Math.round(dot.fy! * 10) / 10] };
  }

  private scene(now = performance.now()): Scene {
    return { shown: (dot) => (this.births.size ? this.shown(dot, now) : 1), arrived: still() ? 1 : ease(Math.min(1, (now - this.arrived) / (tuning.links.appearAllMs + tuning.links.appearMs))), graph: this.graph, options: this.options, camera: this.camera, size: this.size, inks: this.inks, bright: this.bright, lit: this.lit ?? (this.lightOn && !this.grouped ? this.selected : null), selected: this.selected, fade: this.fade, names: this.names, around: this.graph.around !== null, years: this.springs?.years ?? null };
  }

  /** Choose the names that have room: the lit papers' first, then the most cited; a name already there keeps its place. */
  private chooseNames(): void {
    const { k, x, y } = this.camera;
    this.context.font = `400 ${NAME_PX}px ${this.inks.font}`;
    const taken: number[][] = [];
    const chosen = new Set<Dot>();
    const middle = this.lit ?? this.selected;
    if (!this.lightOn && k < 1.7) for (const each of groupNames(this.context, this.scene())) taken.push([each.x - each.w / 2 - 4, each.y - GROUP_PX, each.x + each.w / 2 + 4, each.y + GROUP_PX]);
    this.context.font = `400 ${NAME_PX}px ${this.inks.font}`;
    const least = this.options.names <= 0 ? Infinity : 15 - 13 * this.options.names;
    const rank = (dot: Dot) => (dot === middle ? 1e6 : 0) + (this.lightOn && this.bright.has(dot) ? 1e4 : 0) + (this.named.has(dot) ? 2 : 0) + dot.weight;
    const seen = this.graph.dots.filter((dot) => {
      const px = dot.x * k + x;
      const py = dot.y * k + y;
      return px > -40 && py > -20 && px < this.size.w + 40 && py < this.size.h + 20;
    });
    for (const dot of seen.sort((a, b) => rank(b) - rank(a))) {
      const radius = screenRadius(dot, this.options, k);
      const wanted = this.lightOn ? this.bright.has(dot) : dot.weight * this.options.dots * k ** 0.75 >= least;
      if (!wanted || (this.lightOn && chosen.size >= MOST_NAMES)) continue;
      const half = this.context.measureText(dot.name).width / 2 + 7;
      const cx = dot.x * k + x;
      const top = dot.y * k + y + radius + 2;
      const box = [cx - half, top - 2, cx + half, top + NAME_PX + 7];
      if (dot !== middle && taken.some((other) => box[0] < other[2] && box[2] > other[0] && box[1] < other[3] && box[3] > other[1])) continue;
      taken.push(box);
      chosen.add(dot);
    }
    this.named = chosen;
    for (const dot of chosen) if (!this.names.has(dot)) this.names.set(dot, 0);
  }

  private wake(): void {
    this.stale = true;
    if (this.frame) return;
    this.last = performance.now();
    this.frame = requestAnimationFrame((now) => this.step(now));
  }

  private step(now: number, once = false): void {
    if (this.frame === -1) return;
    const passed = Math.min(64, Math.max(0, now - this.last));
    this.last = now;
    const simulation = this.springs?.simulation;
    let moving = false;
    if (simulation && !once && (simulation.alpha() > COOL || simulation.alphaTarget() > 0) && !(still() && !this.held)) {
      simulation.tick(1);
      moving = true;
      if (this.following && !this.held) this.fit(false);
    }
    if (this.glide) {
      const part = Math.min(1, (now - this.glide.at) / GLIDE_MS);
      const { from, to } = this.glide;
      const e = ease(Math.max(0, part));
      this.camera = { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, k: from.k + (to.k - from.k) * e };
      if (part === 1) this.glide = null;
      moving = true;
    }
    if (this.zoom) {
      this.zoomOn(passed);
      moving = true;
    }
    if (this.births.size || now - this.arrived < tuning.links.appearAllMs + tuning.links.appearMs) moving = true;
    const change = still() ? 1 : passed / FADE_MS;
    const goal = this.lightOn ? 1 : 0;
    if (this.fade !== goal) {
      this.fade = goal > this.fade ? Math.min(1, this.fade + change) : Math.max(0, this.fade - change);
      if (this.fade === 0 && goal === 0) this.bright = new Set();
      moving = true;
    }
    if (moving) this.stale = true;
    if (this.stale && now - this.namedAt > NAMES_MS) {
      this.namedAt = now;
      this.stale = false;
      this.chooseNames();
    } else if (this.stale) moving = true;
    for (const [dot, shown] of this.names) {
      const next = this.named.has(dot) ? Math.min(1, shown + change) : Math.max(0, shown - change);
      if (next !== shown) moving = true;
      if (next) this.names.set(dot, next);
      else if (!this.named.has(dot)) this.names.delete(dot);
    }
    paint(this.context, this.scene(now), window.devicePixelRatio || 1);
    if (once) return;
    this.frame = moving ? requestAnimationFrame((next) => this.step(next)) : 0;
  }
}
