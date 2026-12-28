import { ArrowLeft, Copy, PanelLeft, PanelRight } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { api, onNoteEvent, server, type Anchor, type NewNote, type Note, type Paper } from "../api";
import { linkClick, type Route } from "../nav";
import { useColors } from "../notes/colors";
import { isComment } from "../notes/NoteCard";
import { outbox } from "../notes/outbox";
import { onReturn } from "../ui/banks";
import { citationText } from "../notes/NoteDetail";
import { prefetchCitation } from "../ui/citations";
import { IconButton } from "../ui/controls";
import { download, exportWithMarks } from "./exportPdf";
import { areaBox, aroundPoint, hitNote, hitPath, noteBounds, readSelection, toPage, type Box, type Point } from "./geometry";
import { PageLayer } from "./PageLayer";
import { textEdit, type TextDraft } from "./textDraft";
import { Contents } from "./Contents";
import { FindBar, Pane, PaperNotes, type FindCount } from "./Panels";
import { shotOf } from "./shot";
import { keepTitles, titleOf } from "./paperTitles";
import { textIn } from "./textIn";
import { onSpot, takeSpot } from "./attention";
import { createPen } from "./pen";
import { usePeek } from "./usePeek";
import { useLinkMenu } from "./LinkMenu";
import { resizedText, TEXT_SIZE, textSizeKey, textSizeStep } from "./TextMark";
import { SelectionBar } from "./SelectionBar";
import { Toolbar, TOOLS, type Tool } from "./Toolbar";
import { Cover } from "./Cover";
import { MoreMenu } from "./MoreMenu";
import { pageChrome, type PageChrome } from "./pageChrome";
import { rightDragPans, twoFingersPan } from "./pan";
import { middleDragCopies } from "./clipShot";
import { useViewer } from "./useViewer";
import { keep, recall, restore } from "./viewMemory";
import { pageDiv } from "./viewer";
import { gestureZoom, type GestureZoom } from "./zoom";
import { kept, readFlag, settingsNow, tuning, writeFlag } from "../settings/registry";

type Selected = NonNullable<ReturnType<typeof readSelection>>;

function useDark(): boolean {
  const [dark, setDark] = useState(document.documentElement.dataset.theme === "dark");
  useEffect(() => {
    const watch = new MutationObserver(() => setDark(document.documentElement.dataset.theme === "dark"));
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => watch.disconnect();
  }, []);
  return dark;
}

const PINCH = ["gesturestart", "gesturechange", "gestureend"] as const;
const NO_NOTES: Note[] = [];
/* A paper opened with `?bench=zoom` is measured this long after its pages are laid out, by when the first of them are drawn. */
const BENCH_AFTER_MS = 2500;

/** The size a new box of words starts at: the last one chosen with the size buttons. */
function storedSize(): number {
  try {
    const value = Number(localStorage.getItem(kept.textSize.key));
    return value > 0 ? value : TEXT_SIZE;
  } catch {
    return TEXT_SIZE;
  }
}


function typing(target: EventTarget | null): boolean {
  return Boolean((target as HTMLElement | null)?.closest?.("input, textarea, [contenteditable=true], .cm-editor"));
}

export function ReaderPage({ route }: { route: Extract<Route, { page: "read" }> }) {
  const container = useRef<HTMLDivElement>(null);
  const numbers = useRef<HTMLDivElement>(null);
  const bars = useRef<HTMLDivElement>(null);
  const chrome = useRef<PageChrome | null>(null);
  const [two, setTwo] = useState(() => readFlag(kept.twoPages, false));
  const { view, hosts, current, ready, error, zoomed, refit, fitting } = useViewer(container, route.paper, two);
  const [paper, setPaper] = useState<Paper | null>(null);
  /* The title shown before the server answers: the one kept from the last time this paper was seen (paperTitles.ts). */
  const shown = paper ?? titleOf(route.paper);
  const [notes, setNotes] = useState<Note[]>([]);
  const [tool, setTool] = useState<Tool>("cursor");
  const [selected, setSelected] = useState<string | null>(route.note);
  const [copied, setCopied] = useState(0);
  const [selection, setSelection] = useState<Selected | null>(null);
  const [composer, setComposer] = useState<Note | null>(null);
  const [textDraft, setTextDraft] = useState<TextDraft | null>(null);
  const [left, setLeft] = useState(false);
  const [textSize, setTextSize] = useState(() => storedSize());
  const [right, setRight] = useState(Boolean(route.note));

  /* The page numbers and scrollbars are drawn outside React (pageChrome.ts); they hear which panes lie over the page. */
  useEffect(() => {
    if (!view || !container.current || !numbers.current || !bars.current) return;
    const made = pageChrome(container.current, numbers.current, bars.current, view.bus);
    chrome.current = made;
    return () => {
      made.destroy();
      chrome.current = null;
    };
  }, [view]);
  useEffect(() => chrome.current?.panes(left, right), [view, left, right]);

  /* The zoom benchmark (bench/zoom.ts, spec/reader/benchmark.md): a developer's tool with no place in the menus: by `?bench=zoom` on the address once the paper has had time to draw, or by window.paperbank.bench(). */
  const measuring = useRef(false);
  const measure = useCallback(async () => {
    const element = container.current;
    if (!view || !element || measuring.current) return null;
    measuring.current = true;
    const [{ zoomBench }, { showMeasuring, showResult }] = await Promise.all([import("../bench/zoom"), import("../bench/panel")]);
    const done = showMeasuring();
    try {
      const result = await zoomBench(element, view.viewer, route.paper);
      window.paperbank = { settings: settingsNow, ...window.paperbank, benchResult: result };
      showResult(result);
      return result;
    } finally {
      done();
      measuring.current = false;
    }
  }, [view, route.paper]);
  useEffect(() => {
    if (!view || !ready) return;
    window.paperbank = { settings: settingsNow, ...window.paperbank, bench: measure };
    if (new URLSearchParams(window.location.search).get("bench") !== "zoom") return;
    const timer = window.setTimeout(() => void measure(), BENCH_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [view, ready, measure]);
  useEffect(() => (container.current ? rightDragPans(container.current) : undefined), []);
  useEffect(() => (container.current ? twoFingersPan(container.current, () => viewNow.current?.viewer.panned()) : undefined), []);
  useEffect(() => (container.current ? middleDragCopies(container.current, () => viewNow.current?.pdf ?? null) : undefined), []);
  const [finding, setFinding] = useState<string | null>(route.find);
  const [findCount, setFindCount] = useState<FindCount>(null);
  const readout = useRef<HTMLSpanElement>(null);
  const readoutTimer = useRef<number | undefined>(undefined);
  const zoom = useRef<GestureZoom | null>(null);
  const barFollows = useRef<(() => void) | null>(null);
  const [marksShown, setMarksShown] = useState(() => readFlag(kept.marksShown, true));
  const { color } = useColors();
  const dark = useDark();
  const inkTimer = useRef<number | undefined>(undefined);
  const inkOpen = useRef<{ id: string; page: number; paths: number[][][]; color: string } | null>(null);
  const touched = useRef(new Map<string, number>());
  const peek = usePeek(container, view?.pdf ?? null, route.paper, tool);
  const linkMenu = useLinkMenu(container, view?.pdf ?? null, route.paper);

  /* While the pen is down nothing else may take the page's thread: pdf.js stops drawing pages, and lists, answers and pictures wait until it lifts. pdf.js goes on once the pen has been up for a moment, so a run of quick strokes is one hold. */
  const inkCanvas = useRef<HTMLCanvasElement>(null);
  const viewNow = useRef(view);
  viewNow.current = view;
  const holdTimer = useRef<number | undefined>(undefined);
  const pen = useMemo(
    () =>
      createPen(
        () => inkCanvas.current,
        () => {
          window.clearTimeout(inkTimer.current);
          window.clearTimeout(holdTimer.current);
          viewNow.current?.hold(true);
        },
      ),
    [],
  );

  /* The server's list never undoes what the reader has done: changes still waiting in the outbox, and changes sent after the list was asked for, are applied on top of it. */
  const loadNotes = useCallback(() => {
    const asked = performance.now();
    api.notes({ paper: route.paper, limit: 1000 }).then(
      async (found) => {
        await pen.whenUp();
        setNotes((list) => {
          const shown = new Map<string, Note>();
          for (const note of list) shown.set(note.id, note);
          const changedSinceAsked = (id: string) => (touched.current.get(id) ?? -Infinity) > asked;
          const kept: Note[] = [];
          for (const note of found.notes) {
            if (changedSinceAsked(note.id)) continue;
            const was = shown.get(note.id);
            const same = was && was.updated === note.updated && was.shot === note.shot && (was.replies ?? 0) === (note.replies ?? 0);
            kept.push(same ? was : note);
          }
          for (const note of list) if (changedSinceAsked(note.id)) kept.push(note);
          return outbox.over(route.paper, kept, list, asked);
        });
      },
      () => setNotes((list) => outbox.over(route.paper, list, list, asked)),
    );
  }, [route.paper, pen]);

  useEffect(
    () =>
      outbox.onSettled(async ({ job, note, refused }) => {
        if (job.paper !== route.paper) return;
        await pen.whenUp();
        if (refused && job.op === "create") {
          setNotes((list) => list.filter((n) => n.id !== job.id));
          setComposer((open) => (open && open.id === job.id ? null : open));
        } else if (job.op === "create" && note) {
          setNotes((list) => list.map((n) => (n.id === job.id ? { ...note, anchor: n.anchor, body: n.body, color: n.color, shot: n.shot } : n)));
        }
      }),
    [route.paper, pen],
  );

  const touch = (...ids: string[]) => {
    const now = performance.now();
    for (const id of ids) touched.current.set(id, now);
  };

  const [returns, setReturns] = useState(0);
  useEffect(() => onReturn(() => setReturns((count) => count + 1)), []);
  useEffect(() => {
    const kept = titleOf(route.paper);
    if (kept) document.title = `${kept.label} · ${kept.title}`;
    api.paper(route.paper).then((found) => {
      setPaper(found);
      keepTitles([found]);
      document.title = `${found.label} · ${found.title}`;
      if (found.record?.csl) prefetchCitation(route.paper);
    }, () => undefined);
    loadNotes();
  }, [route.paper, loadNotes, returns]);

  useEffect(() => onNoteEvent((event) => event.kind !== "library" && loadNotes()), [loadNotes]);

  useEffect(() => {
    if (!view || !ready) return;
    const note = route.note ? notes.find((n) => n.id === route.note) : null;
    const left = route.note || route.find ? null : recall(route.paper);
    if (left && (!route.pageNumber || route.pageNumber === left.page)) {
      if (!left.fit) zoomed();
      restore(view, left);
    } else if (route.pageNumber && !note) view.viewer.currentPageNumber = route.pageNumber;
    if (route.find) view.bus.dispatch("find", { source: null, type: "", query: route.find, caseSensitive: false, entireWord: false, highlightAll: true, findPrevious: false, matchDiacritics: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, ready]);

  /* How the paper is shown is kept a moment after each scroll or zoom settles, and when the page goes. */
  useEffect(() => {
    if (!view || !ready) return;
    const paper = route.paper;
    const container = view.viewer.container;
    let timer: number | undefined;
    const soon = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => keep(paper, view, fitting()), 400);
    };
    const now = () => keep(paper, view, fitting());
    const settle = window.setTimeout(() => {
      container.addEventListener("scroll", soon, { passive: true });
      view.bus.on("scalechanged", soon);
    }, 300);
    window.addEventListener("pagehide", now);
    return () => {
      window.clearTimeout(settle);
      window.clearTimeout(timer);
      container.removeEventListener("scroll", soon);
      view.bus.off("scalechanged", soon);
      window.removeEventListener("pagehide", now);
      now();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, ready, route.paper]);

  const scrollToNote = useCallback(
    (note: Note) => {
      if (!view) return;
      const box = noteBounds(note.anchor);
      const pageView = view.viewer.getPageView(note.page - 1);
      if (!box || !pageView) return void (view.viewer.currentPageNumber = note.page);
      const { width, height } = pageView.viewport;
      const [, y] = pageView.viewport.convertToPdfPoint(0, Math.max(0, box[1] * height - 120));
      void width;
      view.viewer.scrollPageIntoView({ pageNumber: note.page, destArray: [null, { name: "XYZ" }, null, y, null] });
    },
    [view],
  );

  const jumped = useRef(false);
  useEffect(() => {
    if (!view || jumped.current || !route.note) return;
    const note = notes.find((n) => n.id === route.note);
    if (note && view.viewer.pagesCount) {
      jumped.current = true;
      scrollToNote(note);
    }
  }, [view, notes, route.note, scrollToNote, hosts]);

  useEffect(() => {
    if (!paper) return;
    const timer = window.setTimeout(() => void api.read(paper.id, current), 1500);
    return () => window.clearTimeout(timer);
  }, [current, paper]);

  /* What the reader sees and selects, for an agent (`paperbank viewing`): sent a moment after it settles, never waited on. */
  useEffect(() => {
    const seen = {
      paper: route.paper,
      page: current,
      selection: selection ? { page: selection.page, quote: selection.quote, rects: selection.rects } : null,
    };
    const timer = window.setTimeout(() => void api.viewing(seen).catch(() => undefined), 250);
    return () => window.clearTimeout(timer);
  }, [route.paper, current, selection]);
  useEffect(() => () => void api.viewing({ paper: null, page: null, selection: null }).catch(() => undefined), []);

  /* An invitation followed to this paper: the view glides to the words (or the page) and lights them up as a selection would, for a moment. */
  const [glow, setGlow] = useState<{ page: number; rects: number[][]; at: number } | null>(null);
  useEffect(() => {
    if (!view || !ready) return;
    const show = () => {
      const spot = takeSpot(route.paper);
      const scroller = container.current;
      const div = spot && scroller ? pageDiv(scroller, spot.page) : null;
      if (!spot || !scroller || !div) return;
      const box = noteBounds({ rects: spot.rects });
      const page = div.getBoundingClientRect();
      const top = page.top - scroller.getBoundingClientRect().top + scroller.scrollTop;
      const target = box ? top + ((box[1] + box[3]) / 2) * page.height - scroller.clientHeight / 2 : top - 56;
      const smooth = !matchMedia("(prefers-reduced-motion: reduce)").matches;
      scroller.scrollTo({ top: Math.max(0, target), behavior: smooth ? "smooth" : "auto" });
      if (spot.rects.length) setGlow({ page: spot.page, rects: spot.rects, at: spot.at });
    };
    show();
    return onSpot(show);
  }, [view, ready, route.paper]);
  useEffect(() => {
    if (!glow) return;
    const timer = window.setTimeout(() => setGlow(null), 4600);
    return () => window.clearTimeout(timer);
  }, [glow]);

  /* pdf.js counts the places found as it reads the pages, and says which one is shown after each step. */
  useEffect(() => {
    if (!view) return;
    const onCount = ({ matchesCount }: { matchesCount: { current: number; total: number } }) => setFindCount({ current: matchesCount.current, total: matchesCount.total });
    view.bus.on("updatefindmatchescount", onCount);
    view.bus.on("updatefindcontrolstate", onCount);
    return () => {
      view.bus.off("updatefindmatchescount", onCount);
      view.bus.off("updatefindcontrolstate", onCount);
    };
  }, [view]);

  /* The zoom readout is written straight to its element: a zoom gesture re-renders nothing. */
  const showScale = useCallback((scale: number) => {
    const element = readout.current;
    if (!element) return;
    element.textContent = `${Math.round(scale * 100)}%`;
    element.style.opacity = "1";
    window.clearTimeout(readoutTimer.current);
    readoutTimer.current = window.setTimeout(() => (element.style.opacity = "0"), 1200);
  }, []);

  useEffect(() => {
    if (!view) return;
    const onScale = ({ scale }: { scale: number }) => showScale(scale);
    view.bus.on("scalechanging", onScale);
    return () => view.bus.off("scalechanging", onScale);
  }, [view, showScale]);

  const upsert = (note: Note) => {
    touch(note.id);
    setNotes((list) => (list.some((n) => n.id === note.id) ? list.map((n) => (n.id === note.id ? { ...n, ...note } : n)) : [...list, note]).filter((n) => !n.deleted));
  };

  useEffect(() => writeFlag(kept.marksShown, marksShown), [marksShown]);
  useEffect(() => writeFlag(kept.twoPages, two), [two]);

  /* Once the frame is painted and the page has a free moment (at most 2 s later), so the work never lands in the middle of a stroke. */
  const afterPaint = (work: () => void) => requestAnimationFrame(() => (window.requestIdleCallback ? window.requestIdleCallback(work, { timeout: 2000 }) : window.setTimeout(work)));

  /* A note's picture is taken once the frame showing the note is painted, shown from this browser, and sent after the note. */
  const picture = (id: string, shot: () => Promise<string | null>) =>
    afterPaint(() => {
      void pen.whenUp().then(shot).then((png) => {
        if (!png) return;
        outbox.shot(id, route.paper, png);
        setNotes((list) => list.map((n) => (n.id === id ? { ...n, shot: true } : n)));
      });
    });

  /* A new note is kept in this browser and is on the page and in the list the instant it is made; the outbox sends it in the background. */
  const draft = (fields: NewNote, shot?: () => Promise<string | null>): Note => {
    const local = outbox.create(fields);
    setNotes((list) => [...list, local]);
    if (shot) picture(local.id, shot);
    return local;
  };

  const removeNote = (id: string) => {
    if (inkOpen.current?.id === id) inkOpen.current = null;
    setNotes((list) => list.filter((n) => n.id !== id));
    outbox.remove(id, route.paper);
  };

  /* A changed anchor (a stroke added or erased, words moved, reshaped or resized) shows at once; the outbox sends it. */
  const reanchor = (id: string, anchor: Anchor) => {
    if (inkOpen.current?.id === id && anchor.paths) inkOpen.current.paths = anchor.paths;
    setNotes((list) => list.map((n) => (n.id === id ? { ...n, anchor } : n)));
    outbox.update(id, route.paper, { anchor });
  };

  /* The pen's strokes on one page join one drawing until the pen rests; the drawing's picture is taken then. */
  const flushNow = useRef(() => {});
  flushNow.current = () => {
    window.clearTimeout(inkTimer.current);
    const open = inkOpen.current;
    inkOpen.current = null;
    if (!open) return;
    const anchor = { paths: open.paths, width: tuning.pen.width };
    const pdf = viewNow.current?.pdf;
    if (pdf) picture(open.id, () => shotOf(pdf, open.page, noteBounds(anchor) as Box, { ...anchor, color: open.color }, 0.012));
  };
  const flushInk = useCallback(() => flushNow.current(), []);

  const chooseTool = useCallback(
    (next: Tool) => {
      flushInk();
      setSelection(null);
      setTool((was) => (was === next && next !== "cursor" ? "cursor" : next));
    },
    [flushInk],
  );

  const mark = (kind: "highlight" | "underline", chosen: Selected, markColor: string, comment: boolean) => {
    window.getSelection()?.removeAllRanges();
    setSelection(null);
    const note = draft({ paper: route.paper, page: chosen.page, kind, anchor: { rects: chosen.rects }, color: markColor, quote: chosen.quote });
    if (comment) setComposer(note);
  };

  const onMouseUp = (event: React.MouseEvent) => {
    if (tool !== "cursor" && tool !== "highlight" && tool !== "underline") return;
    if ((event.target as HTMLElement).closest(".pb-draw button, [role=toolbar]")) return;
    const chosen = readSelection();
    if (chosen) {
      if (tool === "highlight" || tool === "underline") mark(tool, chosen, color, false);
      else setSelection(chosen);
      return;
    }
    setSelection(null);
    const pageEl = (event.target as HTMLElement).closest<HTMLElement>(".page");
    if (!pageEl || (event.target as HTMLElement).closest(".annotationLayer a")) return;
    const page = Number(pageEl.dataset.pageNumber);
    const rect = pageEl.getBoundingClientRect();
    const hit = marksShown ? hitNote(notes.filter((n) => n.page === page), toPage(pageEl, event.clientX, event.clientY), rect.height / rect.width) : null;
    setSelected(hit ? hit.id : null);
    if (hit && isComment(hit)) setRight(true);
  };

  /* An area note keeps the words inside its frame (its quote) and a picture of exactly the frame, drawn from the PDF. */
  const wordsIn = (page: number, box: Box) => {
    const div = container.current ? pageDiv(container.current, page) : null;
    return div ? textIn(div, box) : "";
  };
  const shoot = (page: number, box: Box) => (view ? () => shotOf(view.pdf, page, box) : undefined);
  const frame = (page: number, kind: "region" | "note", anchor: Anchor, box: Box) => {
    const note = draft({ paper: route.paper, page, kind, anchor, color, quote: wordsIn(page, box) }, shoot(page, box));
    setSelected(note.id);
    setComposer(note);
  };
  const onRegion = (page: number, box: Box) => frame(page, "region", { box }, box);
  const onPin = (page: number, point: Point) => frame(page, "note", { point }, aroundPoint(point));

  /* An area note made before notes kept their words (and a sharp picture) gets both the first time it is chosen. */
  const renewed = useRef(new Set<string>());
  useEffect(() => {
    const note = selected ? notes.find((n) => n.id === selected) : null;
    const box = note ? areaBox(note) : null;
    if (!note || !box || note.quote || renewed.current.has(note.id) || outbox.waiting(note.id)) return;
    renewed.current.add(note.id);
    const quote = wordsIn(note.page, box);
    if (quote) {
      setNotes((list) => list.map((n) => (n.id === note.id ? { ...n, quote } : n)));
      outbox.update(note.id, route.paper, { quote });
    }
    const shot = shoot(note.page, box);
    if (shot) picture(note.id, shot);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, notes, view]);

  /* A frame dragged to a new box: the anchor, the words inside and the picture all follow. */
  const reshape = (note: Note, anchor: Anchor) => {
    reanchor(note.id, anchor);
    if ((note.kind !== "region" && note.kind !== "note") || !anchor.box) return;
    const box = anchor.box as Box;
    const quote = wordsIn(note.page, box);
    setNotes((list) => list.map((n) => (n.id === note.id ? { ...n, quote } : n)));
    outbox.update(note.id, route.paper, { quote });
    const shot = shoot(note.page, box);
    if (shot) picture(note.id, shot);
  };

  /* The size buttons beside "Write on the page": the box being written, else the selected words, change at once; the next box takes the new size. */
  const stepText = (step: number) => {
    const words = selected ? notes.find((n) => n.id === selected && n.kind === "text" && n.anchor.box) : null;
    if (textDraft) setTextDraft({ ...textDraft, size: textSizeStep(textDraft.size, step) });
    else if (words) reanchor(words.id, resizedText(words.anchor, step));
    const next = textSizeStep(textDraft?.size ?? words?.anchor.size ?? textSize, step);
    setTextSize(next);
    try {
      localStorage.setItem(kept.textSize.key, String(next));
    } catch {
      /* kept for this visit only */
    }
  };

  /* Words written in a box already there are a change to that note; a new box is a new note. */
  const onTextDone = (written: TextDraft, height: number) => {
    setTextDraft(null);
    const note = written.note;
    if (note) {
      const edit = textEdit(note, written.text, written.size, height);
      if (edit.kind === "remove") {
        removeNote(note.id);
        if (selected === note.id) setSelected(null);
      } else if (edit.kind === "change") {
        setNotes((list) => list.map((n) => (n.id === note.id ? { ...n, ...edit.changes } : n)));
        outbox.update(note.id, route.paper, edit.changes);
      }
      return;
    }
    const text = written.text.trim();
    if (!text) return;
    const perLine = Math.max(8, Math.round((40 * 0.014) / written.size));
    const lines = Math.max(1, Math.ceil(text.length / perLine)) + (text.match(/\n/g)?.length ?? 0);
    const box: Box = [written.point[0], written.point[1], Math.min(1, written.point[0] + 0.34), Math.min(1, written.point[1] + lines * written.size * 1.32)];
    draft({ paper: route.paper, page: written.page, kind: "text", anchor: { box, size: written.size }, color, body: text });
  };

  const onComposed = (note: Note, text: string | null) => {
    setComposer(null);
    if (text !== null) {
      setNotes((list) => list.map((n) => (n.id === note.id ? { ...n, body: text } : n)));
      outbox.update(note.id, route.paper, { body: text });
    } else if (note.kind === "note" && !note.body.trim()) removeNote(note.id);
  };

  const onErase = (page: number, point: Point, aspect: number) => {
    const hit = marksShown ? hitNote(notes.filter((n) => n.page === page && n.id !== composer?.id), point, aspect) : null;
    if (!hit) return;
    const paths = hit.anchor.paths ?? [];
    const stroke = hit.kind === "ink" ? hitPath(hit, point, aspect) : -1;
    if (stroke < 0 || paths.length < 2) {
      removeNote(hit.id);
      if (selected === hit.id) setSelected(null);
      return;
    }
    reanchor(hit.id, { ...hit.anchor, paths: paths.filter((_, k) => k !== stroke) });
  };

  /* The rest that closes a drawing is counted from the moment the pen lifts (the pen stops the count when it goes down). */
  const onStroke = (page: number, path: number[][] | null) => {
    window.clearTimeout(holdTimer.current);
    holdTimer.current = window.setTimeout(() => viewNow.current?.hold(false), 400);
    if (path && inkOpen.current && (inkOpen.current.page !== page || inkOpen.current.color !== color)) flushInk();
    window.clearTimeout(inkTimer.current);
    const open = inkOpen.current;
    if (!path) {
      if (open) inkTimer.current = window.setTimeout(flushInk, 1400);
      return;
    }
    if (open) {
      reanchor(open.id, { paths: [...open.paths, path], width: tuning.pen.width });
    } else {
      const local = draft({ paper: route.paper, page, kind: "ink", anchor: { paths: [path], width: tuning.pen.width }, color });
      inkOpen.current = { id: local.id, page, paths: [path], color };
    }
    inkTimer.current = window.setTimeout(flushInk, 1400);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey !== event.metaKey && event.key.toLowerCase() === "f") {
        event.preventDefault();
        setFinding((was) => was ?? "");
        return;
      }
      if ((event.ctrlKey || event.metaKey) && view && ["=", "+", "-", "0"].includes(event.key)) {
        event.preventDefault();
        if (event.key === "0") {
          zoom.current?.settle();
          refit();
        } else {
          zoomed();
          const box = view.viewer.container.getBoundingClientRect();
          zoom.current?.step(event.key === "-" ? 1 / 1.1 : 1.1, box.left + box.width / 2, box.top + box.height / 2);
        }
        return;
      }
      const words = selected ? notes.find((n) => n.id === selected && n.kind === "text" && n.anchor.box) : null;
      const step = textSizeKey(event);
      if (step && words && !typing(event.target)) {
        event.preventDefault();
        reanchor(words.id, resizedText(words.anchor, step));
        return;
      }
      if (typing(event.target) || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === "Escape") {
        if (selection) {
          window.getSelection()?.removeAllRanges();
          setSelection(null);
        } else if (tool !== "cursor") chooseTool("cursor");
        else setSelected(null);
        return;
      }
      if ((event.key === "Delete" || event.key === "Backspace") && selected) {
        removeNote(selected);
        setSelected(null);
        return;
      }
      if (event.key.toLowerCase() === "c" && selection) {
        mark("highlight", selection, color, true);
        return;
      }
      const choice = TOOLS.find((t) => t.key.toLowerCase() === event.key.toLowerCase());
      if (choice) chooseTool(choice.tool);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  useEffect(() => {
    const element = container.current;
    if (!element || !view) return;
    const gesture = gestureZoom(view.viewer, showScale, (picture) => {
      chrome.current?.gesture(picture);
      barFollows.current?.();
    });
    zoom.current = gesture;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return gesture.settle();
      event.preventDefault();
      zoomed();
      gesture.step(Math.exp(-event.deltaY / tuning.zoom.wheelPixelsPerE), event.clientX, event.clientY);
    };
    /* A trackpad pinch reaches a WebKit page (the macOS app, Safari) as these events, carrying the scale since the fingers went down; Chromium sends it as Ctrl + wheel. */
    let pinched = 1;
    const onPinch = (event: Event) => {
      const { scale, clientX, clientY } = event as Event & { scale: number; clientX: number; clientY: number };
      event.preventDefault();
      if (event.type === "gesturestart") pinched = 1;
      if (event.type !== "gestureend") gesture.grip(true);
      zoomed();
      gesture.step(scale / pinched, clientX, clientY, true);
      pinched = scale;
      if (event.type === "gestureend") gesture.grip(false);
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    for (const name of PINCH) element.addEventListener(name, onPinch);
    return () => {
      element.removeEventListener("wheel", onWheel);
      for (const name of PINCH) element.removeEventListener(name, onPinch);
      gesture.stop();
      zoom.current = null;
    };
  }, [view, showScale]);

  useEffect(() => {
    setFindCount(null);
    if (!view || finding === null) return;
    view.bus.dispatch("find", { source: null, type: "", query: finding, caseSensitive: false, entireWord: false, highlightAll: true, findPrevious: false, matchDiacritics: false });
  }, [finding, view]);

  /* A page whose notes did not change keeps its list, so a new stroke draws one page's marks again, not every page's. */
  const pagesBefore = useRef(new Map<number, Note[]>());
  const byPage = useMemo(() => {
    const found = new Map<number, Note[]>();
    for (const note of notes) {
      const list = found.get(note.page);
      if (list) list.push(note);
      else found.set(note.page, [note]);
    }
    for (const [page, list] of found) {
      const before = pagesBefore.current.get(page);
      if (before && before.length === list.length && before.every((note, k) => note === list[k])) found.set(page, before);
    }
    pagesBefore.current = found;
    return found;
  }, [notes]);

  /* The page layers are memoised; these handlers keep one identity and call the latest closures. */
  const latest = useRef({ onStroke, onErase, onRegion, onPin, onTextDone, onComposed, reshape });
  latest.current = { onStroke, onErase, onRegion, onPin, onTextDone, onComposed, reshape };
  const handlers = useMemo(
    () => ({
      /* The finished stroke is on the page as a note before the pen's own canvas is wiped, in the same frame. */
      onStroke: (page: number, path: number[][] | null) => flushSync(() => latest.current.onStroke(page, path)),
      onErase: (page: number, point: Point, aspect: number) => latest.current.onErase(page, point, aspect),
      onRegion: (page: number, box: Box) => latest.current.onRegion(page, box),
      onPin: (page: number, point: Point) => latest.current.onPin(page, point),
      onTextDone: (draft: TextDraft, height: number) => latest.current.onTextDone(draft, height),
      onComposed: (note: Note, text: string | null) => latest.current.onComposed(note, text),
      onReshape: (note: Note, anchor: Anchor) => latest.current.reshape(note, anchor),
    }),
    [],
  );

  const exportPdf = async () => {
    const full = await Promise.all(notes.map((n) => (outbox.waiting(n.id) ? n : api.note(n.id))));
    const blob = await exportWithMarks(route.paper, full);
    const name = `${paper?.label ?? "paper"} ${paper?.title ?? ""}`.replace(/[^\w .,&-]+/g, "").slice(0, 90).trim();
    download(blob, `${name} (marked).pdf`);
  };

  const exportMarkdown = async () => {
    const text = await fetch(server(`/api/export/${route.paper}.md`)).then((answer) => answer.text());
    download(new Blob([text], { type: "text/markdown" }), `${(paper?.label ?? "notes").replace(/[^\w .&-]+/g, "")} notes.md`);
  };

  /** What an agent needs to find the place: the paper, the page in view, the note chosen, and paperbank's own id of the paper. */
  const copyPlace = () => {
    const page = view?.viewer.currentPageNumber ?? route.pageNumber ?? 1;
    const place = [`${shown?.label ?? ""} "${shown?.title ?? ""}"`, `page ${page}`];
    if (selected) place.push(`note ${selected}`);
    void navigator.clipboard.writeText(`${place.join(", ")} (paperbank ${route.paper})`);
    setCopied((was) => was + 1);
  };

  return (
    <div className="fixed inset-0 bg-[var(--color-canvas)]">
      <div
        ref={container}
        onMouseUp={onMouseUp}
        className="pb-scroller absolute inset-0 overflow-auto"
      >
        <div className="pdfViewer pt-12 pb-6" />
        <div ref={numbers} className="pb-numbers" aria-hidden />
      </div>
      <div ref={bars} aria-hidden />
      <canvas ref={inkCanvas} aria-hidden className="pointer-events-none fixed inset-0 z-20 h-full w-full" />
      {error ? null : <Cover key={route.paper} paper={route.paper} page={route.pageNumber ?? 1} two={two} ready={ready} scroller={container} />}
      {error ? <p className="fixed inset-x-0 top-1/3 text-center text-[var(--color-danger)]">{error}</p> : null}
      {view
        ? Array.from(hosts.entries()).map(([page, host]) => {
            const pageView = view.viewer.getPageView(page - 1);
            const aspect = pageView ? pageView.viewport.height / pageView.viewport.width : 1.294;
            return (
              <PageLayer
                key={page}
                page={page}
                host={host}
                notes={byPage.get(page) ?? NO_NOTES}
                marksShown={marksShown}
                selected={selected}
                dark={dark}
                tool={tool}
                color={color}
                aspect={aspect}
                pen={pen}
                glow={glow && glow.page === page ? glow : null}
                composer={composer && composer.page === page ? composer : null}
                textDraft={textDraft && textDraft.page === page ? textDraft : null}
                textSize={textSize}
                onStroke={handlers.onStroke}
                onErase={handlers.onErase}
                onRegion={handlers.onRegion}
                onPin={handlers.onPin}
                onText={setTextDraft}
                onTextDone={handlers.onTextDone}
                onComposed={handlers.onComposed}
                onReshape={handlers.onReshape}
              />
            );
          })
        : null}

      <div
        data-tauri-drag-region
        className="matte fixed inset-x-0 top-0 z-30 h-10"
        aria-hidden
      />
      <div className="pointer-events-none fixed left-[calc(8px+var(--pb-caption-left,0px))] right-[calc(8px+var(--pb-caption-right,0px))] top-0 z-30 flex h-10 select-none items-center gap-3">
      <div data-tauri-drag-region className="pointer-events-auto flex min-w-0 flex-1 items-center gap-1">
        <a href="/" onClick={(event) => linkClick(event, "/")} aria-label="Library" className="inline-flex size-8 items-center justify-center rounded-[var(--radius-control)] text-[var(--color-ink-muted)] hover:bg-[var(--color-hover)] hover:text-[var(--color-ink)]">
          <ArrowLeft size={16} strokeWidth={1.7} />
        </a>
        <IconButton label={left ? "Hide contents" : "Contents"} onClick={() => setLeft(!left)} active={false}>
          <PanelLeft size={16} strokeWidth={1.6} />
        </IconButton>
        <span data-tauri-drag-region className="ml-1 min-w-0 cursor-default truncate text-[13px] text-[var(--color-ink-faint)]">
          {shown ? <span className="pointer-events-none text-[var(--color-ink-muted)]">{shown.label}</span> : null}
          {shown ? `  ${shown.title}` : ""}
        </span>
      </div>
      <div className="pointer-events-auto flex min-w-0 shrink items-center gap-1">
        <span
          ref={readout}
          className="mr-1 font-[family-name:var(--font-mono)] text-[12px] tabular-nums text-[var(--color-ink-faint)] opacity-0 transition-opacity duration-500"
          aria-hidden
        />
        <Toolbar tool={tool} onTool={chooseTool} onTextSize={stepText} />
        <IconButton label="Copy this place" onClick={copyPlace}>
          <span key={copied} className={copied ? "pb-copied" : undefined}><Copy size={16} strokeWidth={1.6} /></span>
        </IconButton>
        <MoreMenu
          paper={route.paper}
          marksShown={marksShown}
          onMarks={() => setMarksShown(!marksShown)}
          two={two}
          onTwo={() => setTwo(!two)}
          onFind={() => setFinding((was) => (was === null ? "" : null))}
          onExportPdf={() => void exportPdf()}
          onExportMarkdown={() => void exportMarkdown()}
        />
        <IconButton label={right ? "Hide notes" : "Notes"} onClick={() => setRight(!right)}>
          <PanelRight size={16} strokeWidth={1.6} />
        </IconButton>
      </div>
      </div>

      <Pane side="left" open={left}>
        <Contents
          key={route.paper}
          pdf={view?.pdf ?? null}
          open={left}
          title={shown?.title ?? ""}
          onGo={(dest) => void view?.links.goToDestination(dest)}
          onPlace={(page, top) => {
            if (!view) return;
            if (top === null) view.viewer.currentPageNumber = page;
            else view.viewer.scrollPageIntoView({ pageNumber: page, destArray: [null, { name: "XYZ" }, null, top + 36, null] });
          }}
        />
      </Pane>
      <Pane side="right" open={right}>
        <PaperNotes
          notes={notes.filter(isComment).sort((a, b) => a.page - b.page || (noteBounds(a.anchor)?.[1] ?? 0) - (noteBounds(b.anchor)?.[1] ?? 0))}
          selected={selected}
          onSelect={(note) => {
            setSelected(note?.id ?? null);
            if (note) scrollToNote(note);
          }}
          onChange={upsert}
          onRemove={(note) => {
            removeNote(note.id);
            setSelected(null);
          }}
        />
      </Pane>
      {finding !== null ? (
        <FindBar
          value={finding}
          count={findCount}
          onChange={setFinding}
          onStep={(back) => view?.bus.dispatch("find", { source: null, type: "again", query: finding, caseSensitive: false, entireWord: false, highlightAll: true, findPrevious: back, matchDiacritics: false })}
          onClose={() => {
            setFinding(null);
            view?.bus.dispatch("findbarclose", { source: null });
          }}
        />
      ) : null}
      {selection && container.current ? (
        <SelectionBar
          words={selection}
          scroller={container.current}
          follow={barFollows}
          onMark={(kind, markColor) => mark(kind, selection, markColor, false)}
          onComment={(markColor) => mark("highlight", selection, markColor, true)}
          onCopy={() => navigator.clipboard.writeText(citationText({ quote: selection.quote, body: "", page: selection.page, source: paper } as Note))}
        />
      ) : null}
      {peek}
      {linkMenu}
    </div>
  );
}
