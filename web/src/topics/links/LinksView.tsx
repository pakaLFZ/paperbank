import clsx from "clsx";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { api, onNoteEvent, type Folder, type LinksMap, type Paper } from "../../api";
import { go, readHref, topicsHref } from "../../nav";
import { onBack } from "../../ui/banks";
import { Spinner } from "../../ui/Spinner";
import { Pane } from "../../reader/Panels";
import { kept, readFlag, tuning, writeFlag } from "../../settings/registry";
import { typing, type Undoable } from "../useUndo";
import { Engine } from "./engine";
import { build, grouping, type Dot, type Graph } from "./graph";
import { LinkMenu } from "./LinkMenu";
import { LinksBar } from "./LinksBar";
import { LinkOptions } from "./LinkOptions";
import { load, save, type Options } from "./options";
import { MissingPapers } from "./MissingPapers";
import { PaperPanel } from "./PaperPanel";
import { useLinkEdits } from "./useLinkEdits";
import { wheelReader, zoomFactor } from "./wheel";

const CLICK_PX = 4;
/* The panes' widths: --rail-w, and --panel-w and 12 px (reader/Panels.tsx). */
/* From this width of the window the options stand open beside the map. */
const WIDE = 1100;
const LEFT_PANE = 264;
const RIGHT_PANE = 372;
const SETTLE_MS = 300;
const NONE = new Map<string, Paper>();
/* How the papers last stood on the whole map, so coming back to it finds it the same. */
let left: Map<string, { x: number; y: number }> = new Map();

const PINCH = ["gesturestart", "gesturechange", "gestureend"] as const;

/** A button held on the map. `pans`: it moves the map, not the paper under it (the right or middle button, or the left with Space). */
type Press = { x: number; y: number; dot: Dot | null; button: number; pans: boolean; moved: boolean };

/** The Links view of the Topics page, a page of its own with its own top row: which papers cite each other, as a living graph (spec/library/links-map.md). `papers` is null until the library is loaded. */
export function LinksView({ folders, papers: loaded, failed, at, undoable }: { folders: Folder[]; papers: Map<string, Paper> | null; failed: string | null; at: string | null; undoable: Undoable }) {
  const papers = loaded ?? NONE;
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const find = useRef<HTMLInputElement>(null);
  const engine = useRef<Engine | null>(null);
  const press = useRef<Press | null>(null);
  const lastKind = useRef<string | null>(null);
  const [map, setMap] = useState<LinksMap | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [options, setOptions] = useState<Options>(load);
  const [leftOpen, setLeftOpen] = useState(() => readFlag(kept.linksPane, window.innerWidth >= WIDE));
  const [rightOpen, setRightOpen] = useState(at !== null);
  const [alone, setAlone] = useState(false);
  const [joining, setJoining] = useState(false);
  const [pointed, setPointed] = useState<{ dot: Dot; x: number; y: number } | null>(null);
  const [grabbing, setGrabbing] = useState(false);
  const [panning, setPanning] = useState(false);
  const over = useRef(false);
  const spaced = useRef(false);
  const [menu, setMenu] = useState<{ paper: string; x: number; y: number } | null>(null);
  const dark = useDark();

  const selected = useMemo(() => (at ? (papers.has(at) ? at : ([...papers.keys()].find((id) => id.startsWith(at)) ?? null)) : null), [at, papers]);
  const select = useCallback((paper: string | null) => {
    setJoining(false);
    setPointed(null);
    engine.current?.point(null);
    setRightOpen(paper !== null);
    if (!paper) setAlone(false);
    go(topicsHref("links", paper), true);
  }, []);

  const reload = useCallback(() => api.links().then((found) => (setMap(found), setError(null)), (reason: Error) => setError(reason.message)), []);
  useEffect(() => void reload(), [reload, papers]);
  /* A server that was updated or came back is asked again. */
  useEffect(() => (error ? onBack(() => void reload()) : undefined), [error, reload]);
  useEffect(() => {
    let timer: number | undefined;
    const stop = onNoteEvent((event) => {
      if (event.kind !== "links" && event.kind !== "back") return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void reload(), SETTLE_MS);
    });
    return () => {
      window.clearTimeout(timer);
      stop();
    };
  }, [reload]);
  const name = useCallback((paper: string) => papers.get(paper)?.label ?? "the paper", [papers]);
  const edits = useLinkEdits(name, reload, undoable);

  const around = alone ? selected : null;
  /* A paper picked that has no link stands on the map only while it is selected. */
  const guest = useMemo(() => (selected && map && !map.links.some((link) => link.from === selected || link.to === selected) ? selected : null), [selected, map]);
  const graph = useMemo<Graph | null>(() => {
    if (!map || !papers.size) return null;
    const now = engine.current;
    if (now?.graph.dots.length && !now.graph.around) left = now.stood();
    const stood = around && now?.graph.around ? now.stood() : left;
    return build({ map, papers, groups: grouping(options.group, map, folders), unlinked: options.unlinked, sized: options.sized, selected: guest, around, stood });
  }, [map, papers, folders, options.group, options.unlinked, options.sized, guest, around]);

  useLayoutEffect(() => {
    const made = new Engine(canvas.current!, options);
    engine.current = made;
    const element = frame.current!;
    const observer = new ResizeObserver(() => made.resize(element.clientWidth, element.clientHeight));
    observer.observe(element);
    return () => {
      if (made.graph.dots.length && !made.graph.around) left = made.stood();
      observer.disconnect();
      made.destroy();
      engine.current = null;
    };
    // The options in force come with every graph shown.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => engine.current?.recolour(), [dark]);
  useEffect(() => {
    if (!graph || !engine.current) return;
    /* First seen, another set of papers, or another order: from hot. An edit or a slider: a nudge. */
    const kind = `${around ?? ""}|${options.byYear}|${options.unlinked}|${options.group}`;
    /* Back from one paper's links, the whole map stands as it was. */
    const back = !around && engine.current.graph.around !== null;
    const fresh = lastKind.current !== kind && !back;
    lastKind.current = kind;
    engine.current.show(graph, options, fresh ? 1 : 0.3);
  }, [graph, options, around]);
  const paper = selected ? papers.get(selected) : undefined;
  useLayoutEffect(() => {
    if (engine.current) engine.current.covered = { left: leftOpen ? LEFT_PANE : 0, right: rightOpen ? RIGHT_PANE : 0 };
  }, [leftOpen, rightOpen]);
  const reached = useRef<string | null>(null);
  useEffect(() => {
    const engineNow = engine.current;
    if (!graph || !engineNow) return;
    engineNow.select(selected);
    const now = `${selected}|${around}`;
    if (selected && !around && reached.current !== now) engineNow.fit(true, [selected, ...(graph.near.get(selected) ?? [])]);
    reached.current = now;
  }, [graph, selected, around]);

  useEffect(() => {
    const element = canvas.current!;
    const kindOf = wheelReader();
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      setPointed(null);
      const kind = kindOf(event);
      const { x, y } = spot(event);
      if (kind === "slide") engine.current?.panBy(-event.deltaX, -event.deltaY);
      else engine.current?.zoomAt(x, y, zoomFactor(kind, event), kind === "pinch" ? tuning.links.pinchGlideMs : undefined);
    };
    /* WebKit (the macOS app, Safari) sends a pinch as these events, with the scale since the fingers went down. */
    let pinched = 1;
    const onPinch = (event: Event) => {
      event.preventDefault();
      const { scale, clientX, clientY } = event as Event & { scale: number; clientX: number; clientY: number };
      if (event.type === "gesturestart") pinched = 1;
      const { x, y } = spot({ clientX, clientY });
      if (scale > 0) engine.current?.zoomAt(x, y, scale / pinched, tuning.links.pinchGlideMs);
      pinched = scale || pinched;
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    for (const name of PINCH) element.addEventListener(name, onPinch);
    return () => {
      element.removeEventListener("wheel", onWheel);
      for (const name of PINCH) element.removeEventListener(name, onPinch);
    };
  }, []);
  /* Space, held over the map, turns the left button into a pan, also on a paper. */
  useEffect(() => {
    const onSpace = (event: globalThis.KeyboardEvent) => {
      if (event.code !== "Space") return;
      const down = event.type === "keydown";
      if (down && (!over.current || typing(event.target))) return;
      if (down || spaced.current) event.preventDefault();
      spaced.current = down;
      setPanning(down);
    };
    const away = () => {
      spaced.current = false;
      setPanning(false);
    };
    window.addEventListener("keydown", onSpace, true);
    window.addEventListener("keyup", onSpace, true);
    window.addEventListener("blur", away);
    return () => {
      window.removeEventListener("keydown", onSpace, true);
      window.removeEventListener("keyup", onSpace, true);
      window.removeEventListener("blur", away);
    };
  }, []);
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (typing(event.target) || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === "/") {
        event.preventDefault();
        find.current?.focus();
      } else if (event.key === "Escape" && !event.defaultPrevented && selected) select(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected, select]);

  const change = (next: Options) => {
    setOptions(next);
    save(next);
  };
  const point = (id: string | null) => engine.current?.point(id);
  const spot = (event: { clientX: number; clientY: number }) => {
    const rect = canvas.current!.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const onPointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
    if (event.button > 2) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const { x, y } = spot(event);
    press.current = { x, y, dot: engine.current?.at(x, y) ?? null, button: event.button, pans: event.button !== 0 || spaced.current, moved: false };
  };
  const onPointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    const now = engine.current;
    if (!now) return;
    const { x, y } = spot(event);
    const start = press.current;
    if (!start) {
      const dot = event.pointerType === "touch" ? null : now.at(x, y);
      if (dot === (pointed?.dot ?? null)) return;
      point(dot?.id ?? null);
      setPointed(dot ? { dot, ...now.under(dot) } : null);
      return;
    }
    if (!start.moved && Math.hypot(x - start.x, y - start.y) < CLICK_PX) return;
    if (!start.moved) {
      setPointed(null);
      setGrabbing(true);
    }
    const holding = start.dot && !start.pans;
    if (holding) now.hold(start.dot!, x, y);
    else now.panBy(x - (start.moved ? start.x : x), y - (start.moved ? start.y : y));
    start.moved = true;
    start.x = x;
    start.y = y;
  };
  const onPointerUp = (event: PointerEvent<HTMLCanvasElement>) => {
    const start = press.current;
    press.current = null;
    setGrabbing(false);
    if (!start) return;
    const dropped = engine.current?.drop();
    if (dropped) edits.place(dropped.id, dropped.at);
    if (start.moved) return;
    if (start.pans) {
      if (start.dot && start.button === 2) setMenu({ paper: start.dot.id, x: event.clientX, y: event.clientY });
      return;
    }
    select(start.dot?.id ?? null);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLCanvasElement>) => {
    const now = engine.current;
    if (!now || event.ctrlKey || event.metaKey || event.altKey) return;
    const { w, h } = now.size;
    const run: Record<string, () => void> = {
      ArrowLeft: () => now.panBy(60, 0),
      ArrowRight: () => now.panBy(-60, 0),
      ArrowUp: () => now.panBy(0, 60),
      ArrowDown: () => now.panBy(0, -60),
      "+": () => now.zoomAt(w / 2, h / 2, 1.25),
      "=": () => now.zoomAt(w / 2, h / 2, 1.25),
      "-": () => now.zoomAt(w / 2, h / 2, 0.8),
      "0": () => now.fit(true),
      Enter: () => selected && go(readHref(selected)),
    };
    if (!run[event.key]) return;
    event.preventDefault();
    run[event.key]();
  };

  const nothing = loaded && map && !map.links.length && !options.unlinked && !selected;
  const card = pointed && !grabbing && !menu ? papers.get(pointed.dot.id) : null;
  const problem = failed ?? error;
  return (
    <div className="flex h-full flex-col">
    <LinksBar
      papers={papers}
      options={options}
      left={leftOpen}
      right={rightOpen}
      findRef={find}
      onOptions={change}
      onLeft={() => {
        setLeftOpen(!leftOpen);
        writeFlag(kept.linksPane, !leftOpen);
      }}
      onRight={() => setRightOpen(!rightOpen)}
      onFit={() => engine.current?.fit(true)}
      onFind={select}
      onPoint={point}
    />
    <main ref={frame} className="pb-links relative min-h-0 flex-1 overflow-hidden">
      <canvas
        ref={canvas}
        tabIndex={0}
        role="img"
        aria-label="Map of the papers that cite each other. Arrow keys move it, plus and minus zoom, 0 fits it. Find a paper to read its links."
        className={clsx("absolute inset-0 size-full touch-none outline-none", grabbing ? "cursor-grabbing" : panning ? "cursor-grab" : pointed ? "cursor-pointer" : "cursor-grab")}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          press.current = null;
          setGrabbing(false);
          const dropped = engine.current?.drop();
          if (dropped) edits.place(dropped.id, dropped.at);
        }}
        onPointerEnter={() => {
          over.current = true;
        }}
        onPointerLeave={() => {
          over.current = false;
          if (press.current) return;
          setPointed(null);
          point(null);
        }}
        onDoubleClick={(event) => {
          const { x, y } = spot(event);
          const dot = engine.current?.at(x, y);
          if (dot) go(readHref(dot.id));
          else engine.current?.fit(true);
        }}
        onContextMenu={(event) => event.preventDefault()}
        onKeyDown={onKeyDown}
      />
      {problem ? <p role="alert" className="absolute inset-x-0 top-10 text-center text-[var(--color-danger)]">{problem}</p> : null}
      <Spinner active={!problem && (!map || !loaded)} label="Loading links" className="absolute inset-x-0 top-10" />
      {nothing ? <p className="pointer-events-none absolute inset-x-6 top-[40%] text-center text-[var(--color-ink-faint)]">Papers that cite each other are joined here. None of yours do yet.</p> : null}
      {card && pointed ? (
        <div aria-hidden="true" className="glass pointer-events-none absolute z-10 max-w-[320px] -translate-x-1/2 rounded-[var(--radius-control)] px-2.5 py-1.5 text-[13px] leading-snug animate-[pb-fade-in_120ms_var(--ease)]" style={{ left: Math.max(170, Math.min((engine.current?.size.w ?? 0) - 170, pointed.x)), top: pointed.y + 10 }}>
          {card.title}
        </div>
      ) : null}
      <Pane side="left" open={leftOpen}>
        {graph && map ? (
          <LinkOptions
            options={options}
            groups={graph.groups}
            hidden={map.hidden.length > 0}
            placed={Object.keys(map.places).length > 0}
            onChange={change}
            onPointGroup={(key) => engine.current?.pointAt(graph.groups.find((group) => group.key === key)?.dots.map((dot) => dot.id) ?? null)}
            onGroup={(group) => engine.current?.fit(true, group.dots.map((dot) => dot.id))}
            onRestore={() => edits.restore(map.hidden)}
            onFree={() => edits.free(Object.keys(map.places))}
          />
        ) : null}
      </Pane>
      <Pane side="right" open={rightOpen}>
        {paper && graph && map ? (
          <>
          <PaperPanel
            key={paper.id}
            paper={paper}
            papers={papers}
            links={map.links}
            graph={graph}
            placed={Boolean(map.places[paper.id])}
            alone={alone}
            joining={joining}
            edits={edits}
            onAlone={setAlone}
            onJoining={setJoining}
            onGo={select}
            onPoint={point}
            onClose={() => select(null)}
          />
          <MissingPapers key={`missing:${paper.id}`} paper={paper.id} stamp={loaded} onPoint={(citing) => engine.current?.pointAt(citing)} />
          </>
        ) : rightOpen ? (
          <MissingPapers key="missing" paper={null} stamp={loaded} onPoint={(citing) => engine.current?.pointAt(citing)} />
        ) : null}
      </Pane>
      {menu && map ? (
        <LinkMenu
          at={menu}
          placed={Boolean(map.places[menu.paper])}
          onClose={() => setMenu(null)}
          onOpen={() => go(readHref(menu.paper))}
          onJoin={() => {
            select(menu.paper);
            setJoining(true);
          }}
          onAlone={() => {
            select(menu.paper);
            setAlone(true);
          }}
          onFree={() => edits.free([menu.paper])}
        />
      ) : null}
    </main>
    </div>
  );
}

/** Whether the page is dark now, whoever switched it. */
function useDark(): boolean {
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === "dark");
  useEffect(() => {
    const root = document.documentElement;
    const observer = new MutationObserver(() => setDark(root.dataset.theme === "dark"));
    observer.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
    return () => observer.disconnect();
  }, []);
  return dark;
}
