import { useLayoutEffect, useRef } from "react";
import { curve, type MapLink } from "./mapLayout";

/* The folders glide by a CSS transition of this length and ease (styles.css, --move and --ease); the curves glide with them by a script tween, since WebKit cannot transition, or even draw, a path given by the CSS d property. */
const MOVE_MS = 380;
const EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];

type Ends = Pick<MapLink, "x1" | "y1" | "x2" | "y2">;

function bezier(t: number, a: number, b: number): number {
  const u = 1 - t;
  return 3 * u * u * t * a + 3 * u * t * t * b + t * t * t;
}

/** The ease's progress at time fraction x (cubic-bezier, solved for t by bisection). */
function ease(x: number): number {
  const [x1, y1, x2, y2] = EASE;
  let low = 0;
  let high = 1;
  for (let i = 0; i < 24; i++) {
    const mid = (low + high) / 2;
    if (bezier(mid, x1, x2) < x) low = mid;
    else high = mid;
  }
  return bezier((low + high) / 2, y1, y2);
}

function between(from: Ends, to: Ends, p: number): Ends {
  return {
    x1: from.x1 + (to.x1 - from.x1) * p,
    y1: from.y1 + (to.y1 - from.y1) * p,
    x2: from.x2 + (to.x2 - from.x2) * p,
    y2: from.y2 + (to.y2 - from.y2) * p,
  };
}

function same(a: Ends, b: Ends): boolean {
  return a.x1 === b.x1 && a.y1 === b.y1 && a.x2 === b.x2 && a.y2 === b.y2;
}

/** The curves joining every folder and paper to its parent. A curve that stays glides from where it is drawn to its new place; a new one draws itself out of its parent (pb-draw); one that left fades (is-leaving). */
export function MapLinks({ links, leaving }: { links: MapLink[]; leaving: MapLink[] }) {
  const paths = useRef(new Map<string, SVGPathElement>());
  const drawn = useRef(new Map<string, Ends>());
  const frame = useRef(0);

  useLayoutEffect(() => {
    cancelAnimationFrame(frame.current);
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const moves: { path: SVGPathElement; key: string; from: Ends; to: MapLink }[] = [];
    const kept = new Map<string, Ends>();
    for (const link of links) {
      const path = paths.current.get(link.key);
      if (!path) continue;
      const from = drawn.current.get(link.key);
      kept.set(link.key, from ?? link);
      if (!from || still || same(from, link)) {
        path.setAttribute("d", curve({ ...link }));
        kept.set(link.key, link);
      } else {
        moves.push({ path, key: link.key, from, to: link });
      }
    }
    drawn.current = kept;
    if (!moves.length) return;
    const start = performance.now();
    const step = (now: number) => {
      const p = ease(Math.min(1, (now - start) / MOVE_MS));
      for (const move of moves) {
        const at = between(move.from, move.to, p);
        move.path.setAttribute("d", curve({ ...move.to, ...at }));
        drawn.current.set(move.key, at);
      }
      if (p < 1) frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame.current);
  }, [links]);

  return (
    <svg className="pb-map-links" width="1" height="1" aria-hidden="true">
      {links.map((link) => (
        <path
          key={link.key}
          ref={(path) => {
            if (path) paths.current.set(link.key, path);
            else paths.current.delete(link.key);
          }}
          className="pb-map-link"
          pathLength={1}
          d={curve(drawn.current.get(link.key) ? { ...link, ...drawn.current.get(link.key) } : link)}
        />
      ))}
      {leaving.map((link) => (
        <path key={`gone:${link.key}`} className="pb-map-link is-leaving" pathLength={1} d={curve(link)} />
      ))}
    </svg>
  );
}
