import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type Force, type Simulation } from "d3-force";
import { yearPlace, yearPlaces, type Dot, type Graph, type Line } from "./graph";
import { NO_LIMIT, type Options } from "./options";

/** Draws the papers of one group towards its middle; ordered by year, only up and down. */
function gathering(graph: Graph, strength: number, upright: boolean): Force<Dot, undefined> {
  return (alpha) => {
    for (const { dots } of graph.groups) {
      if (dots.length < 2) continue;
      let x = 0;
      let y = 0;
      for (const dot of dots) {
        x += dot.x;
        y += dot.y;
      }
      x /= dots.length;
      y /= dots.length;
      for (const dot of dots) {
        if (!upright) dot.vx += (x - dot.x) * strength * alpha;
        dot.vy += (y - dot.y) * strength * alpha;
      }
    }
  };
}

/** Takes each paper to its own year and keeps it there, whatever the springs say: it is the last force, and sets the speed across anew. */
function byYear(graph: Graph, years: Years): Force<Dot, undefined> {
  const to = new Map(graph.dots.map((dot) => [dot, yearPlace(dot, years)]));
  return () => {
    for (const [dot, x] of to) dot.vx = (x - dot.x) * 0.4;
  };
}

/** Pulls the ends of a link that is longer than `most` back to that length, however cool the springs are. */
function limiting(lines: Line[], most: number): Force<Dot, undefined> {
  return (alpha) => {
    for (const { source, target } of lines) {
      const dx = target.x + target.vx - source.x - source.vx;
      const dy = target.y + target.vy - source.y - source.vy;
      const length = Math.hypot(dx, dy);
      if (length <= most) continue;
      const back = ((length - most) / length) * 0.5 * Math.max(0.25, alpha);
      target.vx -= dx * back;
      target.vy -= dy * back;
      source.vx += dx * back;
      source.vy += dy * back;
    }
  };
}

type Years = ReturnType<typeof yearPlaces>;
export type Springs = { simulation: Simulation<Dot, undefined>; years: Years | null };

/** The springs of a graph under the reader's options, at rest until ticked: the same graph and options always settle the same way. */
export function springs(graph: Graph, options: Options): Springs {
  const years = options.byYear ? yearPlaces(graph.dots) : null;
  const held = options.together * 0.16;
  const degree = new Map<Dot, number>();
  for (const { source, target } of graph.lines) {
    degree.set(source, (degree.get(source) ?? 0) + 1);
    degree.set(target, (degree.get(target) ?? 0) + 1);
  }
  for (const dot of graph.dots) {
    dot.fx = dot.place && !years ? dot.place.x : null;
    dot.fy = dot.place ? dot.place.y : null;
  }
  const simulation = forceSimulation(graph.dots)
    .stop()
    .force("apart", forceManyBody<Dot>().strength((dot) => -options.apart * (90 + 9 * dot.radius)).distanceMax(700))
    .force("links", forceLink<Dot, Line>(graph.lines)
      .distance(({ source, target }) => options.length + source.radius + target.radius)
      .strength(({ source, target }) => (2 * options.pull) / Math.min(degree.get(source)!, degree.get(target)!)))
    .force("across", forceX<Dot>(0).strength(held))
    /* Ordered by year the map is wide already, so it may grow tall. */
    .force("down", forceY<Dot>(0).strength(years ? held * 0.25 : held))
    .force("touch", forceCollide<Dot>((dot) => dot.radius * options.dots + 2).strength(0.7));
  if (options.gather > 0) simulation.force("gather", gathering(graph, options.gather * 0.5, Boolean(years)));
  if (options.longest < NO_LIMIT) simulation.force("longest", limiting(graph.lines, options.longest));
  if (years) simulation.force("year", byYear(graph, years));
  return { simulation, years };
}
