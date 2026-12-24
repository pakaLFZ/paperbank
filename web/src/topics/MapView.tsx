import clsx from "clsx";
import { FolderPlus, Scan } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import type { Folder, Paper } from "../api";
import { IconButton } from "../ui/controls";
import { MapLinks } from "./MapLinks";
import { holder, isOwn } from "./folderEdits";
import { bounds, layout, type MapLink, type MapNode, type Measure, type Places } from "./mapLayout";
import { MapMenu, type Subject } from "./MapMenu";
import { MapNodeView, type At } from "./MapNodeView";
import { PINNED, trail } from "./model";
import type { FolderEdits } from "./useFolderEdits";
import { useNodeDrag } from "./useNodeDrag";

const MARGIN = 40;
const LEAVE_MS = 200;
/* A right press that moves less than this is a click: it opens the menu instead of dragging the map. */
const CLICK_PX = 5;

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

export function MapView({ folders, papers, open, places, edits, onToggle }: {
  folders: Folder[];
  papers: Map<string, Paper>;
  open: string[];
  places: Places;
  edits: FolderEdits;
  onToggle: (key: string, open: boolean) => void;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [camera, setCamera] = useState({ x: 0, y: 0, k: 1 });
  const [glide, setGlide] = useState(false);
  const [dragging, setDragging] = useState(false);
  const fitted = useRef(false);
  const reveal = useRef<string | null>(null);
  const pan = useRef<{ x: number; y: number; cx: number; cy: number; menu: string | null | undefined } | null>(null);
  const [menu, setMenu] = useState<{ subject: Subject; at: At } | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const measure = useMemo(makeMeasure, []);
  const opened = useMemo(() => new Set(open), [open]);
  const { nodes, links } = useMemo(() => layout(folders, papers, opened, measure, places), [folders, papers, opened, measure, places]);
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
    const key = reveal.current ?? renaming;
    reveal.current = null;
    if (!key || !size) return;
    const branch = nodes.filter((node) => node.key === key || node.path.includes(key));
    if (!branch.length) return;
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
  }, [nodes, size, renaming]);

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

  const folderAt = (key: string) => trail(folders, key).at(-1) ?? null;
  const canDrop = (node: MapNode, target: MapNode) => {
    if (target.key === PINNED || target.key === node.key || target.path.includes(node.key)) return false;
    if (!node.paper) return target.kind === "root" ? node.path.length > 0 : target.key !== node.path.at(-1);
    const now = holder(folders.filter((folder) => folder.key !== PINNED), node.paper);
    return target.kind === "root" ? Boolean(now && isOwn(now)) : target.key !== now?.key;
  };
  const onDrop = (node: MapNode, target: MapNode) => {
    const into = target.kind === "root" ? null : folderAt(target.key);
    if (node.paper) return into ? edits.movePaper(node.paper, into) : edits.filePaper(node.paper, "");
    const folder = folderAt(node.key);
    if (folder) edits.moveFolder(folder, into);
  };
  const { drag, press, move, release, cancel, swallowClick } = useNodeDrag({ frame, camera, nodes, canDrop, onDrop });

  const openMenu = (key: string | null, at: At) => {
    const node = key ? nodes.find((each) => each.key === key) : null;
    if (!node) return setMenu({ subject: { map: true }, at });
    if (node.key === PINNED) return;
    if (node.paper) {
      const now = holder(folders.filter((folder) => folder.key !== PINNED), node.paper);
      return setMenu({ subject: { paper: node.paper, own: Boolean(now && isOwn(now)) }, at });
    }
    const folder = folderAt(node.key);
    if (folder) setMenu({ subject: { folder }, at });
  };
  const create = async (inside: Folder | null) => {
    const made = await edits.create(inside);
    if (!made) return;
    /* Every folder on the way down to the new one stands open, under the keys they have now. */
    if (inside) onToggle(made.above, true);
    setRenaming(made.folder.key);
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const target = event.target as Element;
    if (target.closest("[data-map-chrome], [data-map-more], input")) return;
    const focused = document.activeElement;
    if (focused instanceof HTMLElement && focused.matches(".pb-map-name")) focused.blur();
    const key = target.closest<HTMLElement>("[data-map-key]")?.dataset.mapKey;
    const onNode = Boolean(target.closest("[data-map-node]"));
    if (event.button === 0 && onNode) {
      const node = nodes.find((each) => each.key === key);
      if (node && node.key !== PINNED && event.pointerType !== "touch") press(event, node);
      return;
    }
    if (event.button !== 0 && event.button !== 2) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    pan.current = { x: event.clientX, y: event.clientY, cx: camera.x, cy: camera.y, menu: event.button === 2 ? key || null : undefined };
    setGlide(false);
    setDragging(true);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    move(event);
    const start = pan.current;
    if (!start) return;
    if (start.menu !== undefined && Math.hypot(event.clientX - start.x, event.clientY - start.y) < CLICK_PX) return;
    start.menu = undefined;
    setCamera((was) => ({ ...was, x: start.cx + event.clientX - start.x, y: start.cy + event.clientY - start.y }));
  };
  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    release();
    const clicked = pan.current?.menu;
    pan.current = null;
    setDragging(false);
    if (clicked !== undefined) openMenu(clicked, { x: event.clientX, y: event.clientY });
  };
  const onPointerCancel = () => {
    cancel();
    pan.current = null;
    setDragging(false);
  };

  const toggle = (node: MapNode) => {
    if (!node.open) reveal.current = node.key;
    onToggle(node.key, !node.open);
  };

  return (
    <>
    <div
      ref={frame}
      className={clsx("pb-map relative h-full overflow-hidden", dragging || drag ? "cursor-grabbing" : "cursor-grab", drag && "is-moving")}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onClickCapture={(event) => {
        if (!swallowClick()) return;
        event.preventDefault();
        event.stopPropagation();
      }}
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
        <MapLinks links={links} leaving={leaving.links} />
        {nodes.map((node) => (
          <MapNodeView
            key={node.key || "library"}
            node={node}
            papers={papers}
            onToggle={toggle}
            onMenu={(each, at) => openMenu(each.key, at)}
            onRename={(each) => setRenaming(each.key)}
            renaming={renaming === node.key}
            onRenamed={(each, name, byKey) => {
              setRenaming(null);
              if (byKey) requestAnimationFrame(() => frame.current?.querySelector<HTMLElement>(`[data-map-key="${CSS.escape(each.key)}"] button`)?.focus());
              const folder = folderAt(each.key);
              if (folder && name !== null) edits.rename(folder, name);
            }}
            held={drag?.node.key === node.key}
            target={drag?.target?.key === node.key}
          />
        ))}
        {leaving.nodes.map((node) => (
          <MapNodeView key={`gone:${node.key}`} node={node} papers={papers} leaving />
        ))}
      </div>
      <div data-map-chrome className="glass absolute bottom-4 right-4 flex gap-0.5 rounded-[var(--radius-menu)] p-1">
        <IconButton label="New folder" tipSide="top" onClick={() => void create(null)}>
          <FolderPlus size={16} strokeWidth={1.6} />
        </IconButton>
        <IconButton label="Fit to view" tipSide="top" onClick={() => fit(true)}>
          <Scan size={16} strokeWidth={1.6} />
        </IconButton>
      </div>
      {drag ? (
        <div className="pb-map-ghost glass" style={{ left: drag.x, top: drag.y }} role="status">
          <span className="truncate">{drag.node.label}</span>
          {drag.target ? <span className="shrink-0 text-[var(--color-ink-faint)]">{landing(drag.node, drag.target)}</span> : null}
        </div>
      ) : null}
    </div>
    {/* Beside the map, not in it: React hands a portal's presses to its parents, and the map would take them for a pan. */}
    {menu ? (
      <MapMenu key={`${menu.at.x}:${menu.at.y}`} subject={menu.subject} at={menu.at} edits={edits} onClose={() => setMenu(null)} onRename={(folder) => setRenaming(folder.key)} onCreate={(inside) => void create(inside)} />
    ) : null}
    </>
  );
}

/** What letting go here does, said beside the name being dragged. */
function landing(node: MapNode, target: MapNode): string {
  if (target.kind !== "root") return `to ${target.label}`;
  return node.paper ? "sort automatically" : "to the top";
}
