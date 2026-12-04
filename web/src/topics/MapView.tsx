import { Button } from "@ui-sdk/react/button";
import clsx from "clsx";
import { Scan } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import type { Folder, Paper } from "../api";
import { readSoon } from "../library/PaperRow";
import { linkClick, readHref } from "../nav";
import { IconButton } from "../ui/controls";
import { bounds, box, curve, layout, type MapLink, type MapNode, type Measure } from "./mapLayout";
import { travelName } from "./model";

const MARGIN = 40;
const LEAVE_MS = 200;

function makeMeasure(): Measure {
  const context = document.createElement("canvas").getContext("2d");
  const family = getComputedStyle(document.body).fontFamily;
  const fonts = { root: `600 15px ${family}`, top: `500 14px ${family}`, sub: `500 13px ${family}`, paper: `400 13px ${family}` };
  const known = new Map<string, number>();
  return (text, kind) => {
    const key = kind + text;
    let width = known.get(key);
    if (width === undefined) {
      if (context) context.font = fonts[kind];
      width = Math.ceil((context?.measureText(text).width ?? text.length * 7) * 1.02) + 2;
      known.set(key, width);
    }
    return width;
  };
}

/** What left the map at the last change, kept on screen for one short fade so a closing branch folds away instead of vanishing. */
function useLeaving(nodes: MapNode[], links: MapLink[]) {
  const last = useRef<{ nodes: MapNode[]; links: MapLink[] }>({ nodes: [], links: [] });
  const [leaving, setLeaving] = useState<{ nodes: MapNode[]; links: MapLink[] }>({ nodes: [], links: [] });
  useLayoutEffect(() => {
    const kept = new Set(nodes.map((node) => node.key));
    const keptLinks = new Set(links.map((link) => link.key));
    const gone = {
      nodes: last.current.nodes.filter((node) => !kept.has(node.key)),
      links: last.current.links.filter((link) => !keptLinks.has(link.key)),
    };
    last.current = { nodes, links };
    if (!gone.nodes.length && !gone.links.length) return;
    setLeaving(gone);
    const timer = window.setTimeout(() => setLeaving({ nodes: [], links: [] }), LEAVE_MS);
    return () => window.clearTimeout(timer);
  }, [nodes, links]);
  return leaving;
}

export function MapView({ folders, papers, open, onToggle }: {
  folders: Folder[];
  papers: Map<string, Paper>;
  open: string[];
  onToggle: (key: string, open: boolean) => void;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [camera, setCamera] = useState({ x: 0, y: 0, k: 1 });
  const [glide, setGlide] = useState(false);
  const [dragging, setDragging] = useState(false);
  const fitted = useRef(false);
  const reveal = useRef<string | null>(null);
  const drag = useRef<{ x: number; y: number; cx: number; cy: number } | null>(null);
  const measure = useMemo(makeMeasure, []);
  const opened = useMemo(() => new Set(open), [open]);
  const { nodes, links } = useMemo(() => layout(folders, papers, opened, measure), [folders, papers, opened, measure]);
  const leaving = useLeaving(nodes, links);

  useLayoutEffect(() => {
    const element = frame.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setSize({ w: element.clientWidth, h: element.clientHeight }));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const fit = useCallback((animate: boolean) => {
    if (!size || nodes.length < 2) return;
    const b = bounds(nodes);
    const k = Math.max(0.35, Math.min(1, (size.w - 2 * MARGIN) / (b.right - b.left), (size.h - 2 * MARGIN) / (b.bottom - b.top)));
    setGlide(animate);
    setCamera({ k, x: size.w / 2 - ((b.left + b.right) / 2) * k, y: size.h / 2 - ((b.top + b.bottom) / 2) * k });
  }, [nodes, size]);

  useEffect(() => {
    if (fitted.current || !size || nodes.length < 2) return;
    fitted.current = true;
    fit(false);
  }, [fit, nodes, size]);

  useEffect(() => {
    const key = reveal.current;
    reveal.current = null;
    if (!key || !size) return;
    const branch = nodes.filter((node) => node.key === key || node.path.includes(key));
    if (branch.length < 2) return;
    const b = bounds(branch);
    setCamera((was) => {
      const left = was.x + b.left * was.k;
      const right = was.x + b.right * was.k;
      const top = was.y + b.top * was.k;
      const bottom = was.y + b.bottom * was.k;
      const side = branch[0].side;
      let dx = 0;
      let dy = 0;
      if (right - left > size.w - 2 * MARGIN) dx = side > 0 ? MARGIN - left : size.w - MARGIN - right;
      else if (left < MARGIN) dx = MARGIN - left;
      else if (right > size.w - MARGIN) dx = size.w - MARGIN - right;
      if (bottom - top > size.h - 2 * MARGIN) dy = MARGIN - top;
      else if (top < MARGIN) dy = MARGIN - top;
      else if (bottom > size.h - MARGIN) dy = size.h - MARGIN - bottom;
      if (!dx && !dy) return was;
      setGlide(true);
      return { ...was, x: was.x + dx, y: was.y + dy };
    });
  }, [nodes, size]);

  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      setGlide(false);
      const rect = element.getBoundingClientRect();
      const px = event.clientX - rect.left;
      const py = event.clientY - rect.top;
      const scale = event.deltaMode === 1 ? 16 : 1;
      if (event.ctrlKey || event.metaKey) {
        const factor = Math.exp(-event.deltaY * scale * 0.0022);
        setCamera((was) => {
          const k = Math.max(0.25, Math.min(2.5, was.k * factor));
          const ratio = k / was.k;
          return { k, x: px - (px - was.x) * ratio, y: py - (py - was.y) * ratio };
        });
      } else {
        setCamera((was) => ({ ...was, x: was.x - event.deltaX * scale, y: was.y - event.deltaY * scale }));
      }
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, []);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const target = event.target as Element;
    if (target.closest("[data-map-chrome]")) return;
    if (event.button !== 2 && (event.button !== 0 || target.closest("[data-map-node]"))) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, y: event.clientY, cx: camera.x, cy: camera.y };
    setGlide(false);
    setDragging(true);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const start = drag.current;
    if (!start) return;
    setCamera((was) => ({ ...was, x: start.cx + event.clientX - start.x, y: start.cy + event.clientY - start.y }));
  };
  const onPointerUp = () => {
    drag.current = null;
    setDragging(false);
  };

  const toggle = (node: MapNode) => {
    if (!node.open) reveal.current = node.key;
    onToggle(node.key, !node.open);
  };

  return (
    <div
      ref={frame}
      className={clsx("pb-map relative h-full overflow-hidden", dragging ? "cursor-grabbing" : "cursor-grab")}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onContextMenu={(event) => event.preventDefault()}
      onDoubleClick={(event) => {
        if (!(event.target as Element).closest("[data-map-node], [data-map-chrome]")) fit(true);
      }}
    >
      <div
        className={clsx("pb-map-canvas", glide && "is-gliding", !size && "invisible")}
        style={{ transform: `translate(${camera.x}px, ${camera.y}px) scale(${camera.k})` }}
        onTransitionEnd={(event) => {
          if (event.target === event.currentTarget) setGlide(false);
        }}
      >
        <svg className="pb-map-links" width="1" height="1" aria-hidden="true">
          {links.map((link) => (
            <path key={link.key} className="pb-map-link" pathLength={1} style={{ d: `path("${curve(link)}")` } as CSSProperties} />
          ))}
          {leaving.links.map((link) => (
            <path key={`gone:${link.key}`} className="pb-map-link is-leaving" pathLength={1} style={{ d: `path("${curve(link)}")` } as CSSProperties} />
          ))}
        </svg>
        {nodes.map((node) => (
          <Node key={node.key || "library"} node={node} papers={papers} onToggle={toggle} />
        ))}
        {leaving.nodes.map((node) => (
          <Node key={`gone:${node.key}`} node={node} papers={papers} leaving />
        ))}
      </div>
      <div data-map-chrome className="glass absolute bottom-4 right-4 rounded-[var(--radius-menu)] p-1">
        <IconButton label="Fit to view" tipSide="top" onClick={() => fit(true)}>
          <Scan size={16} strokeWidth={1.6} />
        </IconButton>
      </div>
    </div>
  );
}

function Node({ node, papers, onToggle, leaving }: {
  node: MapNode;
  papers: Map<string, Paper>;
  onToggle?: (node: MapNode) => void;
  leaving?: boolean;
}) {
  const b = box(node);
  const style = {
    transform: `translate(${b.left}px, ${b.top}px)`,
    width: node.w,
    height: node.h,
    "--side": node.side,
  } as CSSProperties;
  const className = clsx("pb-map-node", leaving && "is-leaving");
  if (node.kind === "root") {
    return (
      <div className={clsx(className, "pb-map-root")} style={style}>
        {node.label}
      </div>
    );
  }
  if (node.kind === "folder") {
    return (
      <Button
        data-map-node
        tabIndex={leaving ? -1 : undefined}
        aria-expanded={node.open}
        aria-label={`${node.open ? "Close" : "Open"} ${node.label}`}
        onClick={() => onToggle?.(node)}
        className={clsx(className, "pb-map-folder", node.depth === 1 ? "is-top" : "is-sub", node.open && "is-open")}
        style={style}
      >
        <span className="truncate" style={node.depth === 1 && !leaving ? { viewTransitionName: travelName(node.key) } : undefined}>
          {node.label}
        </span>
      </Button>
    );
  }
  const paper = node.paper ? papers.get(node.paper) : undefined;
  const href = readHref(node.paper ?? "", paper?.read?.page ?? null);
  return (
    <a
      data-map-node
      href={href}
      tabIndex={leaving ? -1 : undefined}
      {...readSoon(node.paper ?? "", paper?.read?.page ?? null)}
      onClick={(event) => linkClick(event, href)}
      className={clsx(className, "pb-map-paper", node.side < 0 && "is-left")}
      style={style}
    >
      <span className="pb-map-dot" aria-hidden="true" />
      <span className="truncate">{node.label}</span>
    </a>
  );
}
