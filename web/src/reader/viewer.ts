import { AnnotationMode, getDocument, GlobalWorkerOptions, OutputScale, PDFWorker, type PDFDocumentLoadingTask, type PDFDocumentProxy } from "pdfjs-dist";
import { EventBus, PDFFindController, PDFLinkService, PDFPageView, PDFViewer, RenderingStates, SpreadMode } from "pdfjs-dist/web/pdf_viewer.mjs";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { server } from "../api";

GlobalWorkerOptions.workerSrc = workerUrl;

/* One pdf.js worker, started with the app and kept for every paper, so opening a paper does not first start and compile a worker. */
let worker: PDFWorker | null = null;
function sharedWorker(): PDFWorker {
  if (!worker || worker.destroyed) worker = new PDFWorker();
  return worker;
}
sharedWorker();

/* Papers being loaded or recently read, newest last: a paper pointed at in the library starts loading before the click, and one read a moment ago opens again at once. */
const KEPT = 3;
const loading = new Map<string, PDFDocumentLoadingTask>();
const reading = new Set<string>();

function load(paper: string): PDFDocumentLoadingTask {
  let task = loading.get(paper);
  if (task) loading.delete(paper);
  else
    task = getDocument({
      url: server(`/pdf/${paper}`),
      worker: sharedWorker(),
      enableHWA: true,
      cMapUrl: "/assets/pdfjs/cmaps/",
      cMapPacked: true,
      standardFontDataUrl: "/assets/pdfjs/standard_fonts/",
      wasmUrl: "/assets/pdfjs/wasm/",
      iccUrl: "/assets/pdfjs/iccs/",
    });
  loading.set(paper, task);
  for (const [old, oldTask] of loading) {
    if (loading.size <= KEPT) break;
    if (reading.has(old)) continue;
    loading.delete(old);
    void oldTask.destroy();
  }
  return task;
}

/** The picture the server keeps of one page (pagepics.py). */
export function pictureUrl(paper: string, page: number): string {
  return server(`/pages/${paper}/${page}.jpg`);
}

/** Start reading a paper, and fetch the picture of the page it will open on, before it is opened. */
export function preload(paper: string, page = 1): void {
  load(paper);
  new Image().src = pictureUrl(paper, page);
}

/* A whole page at fit width on a 2x screen (about 8.4 million pixels) is one sharp canvas, drawn once. Zoomed past about 140 % of that, pdf.js draws a sharp canvas of the visible part only (its detail canvas), over a canvas of the whole page, so text stays crisp at any zoom. The detail canvas may be twice as large as a page's: it then reaches about three quarters of a view past every edge of the view, so a drag across the page stays inside it. */
const MAX_CANVAS_PIXELS = 2 ** 24;
const DETAIL_PIXELS = 2 ** 25;
/* Once the visible pages are drawn, this many more are drawn ahead in the scroll direction, so reading on finds them ready: all of them once scrolling and zooming have paused QUIET_MS, the next one (the next pair in two-page mode) at once while the view moves slowly. A page ahead is drawn only if it begins within AHEAD_VIEWS view heights. They fit pdf.js's cache of ten drawn pages. */
const PAGES_AHEAD = 3;
const QUIET_MS = 150;
const AHEAD_VIEWS = 6;
/* No scroll event for this long: the view stands still. Faster than FAST view heights a second nothing can be read, so nothing is drawn. */
const STILL_MS = 100;
const FAST = 4;
/* While two fingers pan a zoomed page slower than SLOW view heights a second, its sharp part is drawn as it goes, if the last such drawing was on screen within SHARP_BUDGET_MS of being asked for (a page of text is, in a frame or two). A faster pan, or a costlier page, waits for the fingers to rest: each such drawing costs a frame or two, which a slow pan hides and a fast one shows. */
const SHARP_BUDGET_MS = 40;
const SLOW = 0.5;
/* pdf.js shows a page it is still drawing after this long, and at once when its drawing is paused. Its picture stays until it is drawn whole instead; only an endless wait also covers the pause. */
const NEVER_HALF_DRAWN = Infinity;

/* Zoomed past the cap, pdf.js draws the whole page at a quarter of the capped size under its sharp canvas of the visible part, so a pan that outruns the sharp part shows a blur. The whole page is drawn at the cap itself instead: what a pan uncovers is only a little soft until the sharp part follows. */
type Sized = { viewport: { width: number; height: number }; outputScale: OutputScale; maxCanvasPixels: number; maxCanvasDim: number; capCanvasAreaFactor: number };
const updatePage = PDFPageView.prototype.update;
PDFPageView.prototype.update = function (this: PDFPageView, ...args: Parameters<typeof updatePage>) {
  updatePage.apply(this, args);
  const view = this as unknown as Sized;
  const whole = new OutputScale();
  if (whole.limitCanvas(view.viewport.width, view.viewport.height, view.maxCanvasPixels, view.maxCanvasDim, view.capCanvasAreaFactor)) view.outputScale = whole;
};
const updateVisibleArea = PDFPageView.prototype.updateVisibleArea;
PDFPageView.prototype.updateVisibleArea = function (this: PDFPageView, ...args: Parameters<typeof updateVisibleArea>) {
  const view = this as unknown as Sized;
  const { maxCanvasPixels, capCanvasAreaFactor } = view;
  if (maxCanvasPixels > 0) {
    view.maxCanvasPixels = DETAIL_PIXELS;
    view.capCanvasAreaFactor = -1;
  }
  try {
    updateVisibleArea.apply(this, args);
  } finally {
    view.maxCanvasPixels = maxCanvasPixels;
    view.capCanvasAreaFactor = capCanvasAreaFactor;
  }
};

/* A page's first drawing past the canvas cap records where each drawing step lands, and its sharp canvases then run only the steps that touch them. pdf.js keeps that record even when the drawing is cancelled before it ends (a zoom back under the cap while it is paused), and every sharp canvas of the page then skips the steps never recorded: a white sheet. A record left by a drawing that was cut short is thrown away, so the next whole drawing makes it again. */
type Recorded = { renderTask: unknown; pdfPage: { recordedBBoxes: unknown } | null; recordedBBoxes: unknown };
const cancelRendering = PDFPageView.prototype.cancelRendering;
PDFPageView.prototype.cancelRendering = function (this: PDFPageView, ...args: Parameters<typeof cancelRendering>) {
  const view = this as unknown as Recorded;
  const cut = view.renderTask && view.pdfPage && !view.pdfPage.recordedBBoxes ? view.pdfPage : null;
  cancelRendering.apply(this, args);
  if (cut) cut.recordedBBoxes = null;
};

type PageView = { id: number; div: HTMLElement; pdfPage: unknown; renderingState: number; setPdfPage: (page: unknown) => void };
type VisiblePages = { first?: { id: number }; last?: { id: number } };

export class ReadAheadViewer extends PDFViewer {
  #scrolledAt = 0;
  #scaledAt = 0;
  #speed = 0;
  #at: [number, number] = [0, 0];
  #pressed = false;
  #pannedAt = 0;
  #began = new WeakMap<object, number>();
  #sharpCost = Infinity;
  #held = new Set<string>();
  #wake: number | undefined;
  #listening = new AbortController();

  constructor(options: ConstructorParameters<typeof PDFViewer>[0]) {
    super(options);
    this.eventBus.on("scalechanging", () => {
      this.#scaledAt = performance.now();
    });
    const queue = this.renderingQueue;
    if (queue) {
      const highest = queue.isHighestPriority.bind(queue);
      queue.isHighestPriority = (view) => !this.#wait() && highest(view);
      const render = queue.renderView.bind(queue);
      queue.renderView = (view) => {
        this.#began.set(view, performance.now());
        return render(view);
      };
    }
    this.eventBus.on("pagerendered", ({ source, isDetailView }: { source: object; isDetailView: boolean }) => {
      if (isDetailView) this.#sharpCost = performance.now() - (this.#began.get(source) ?? -Infinity);
    });
    const press = (event: PointerEvent) => {
      this.#pressed = event.buttons !== 0;
      if (!this.#pressed) this.#draw();
    };
    for (const name of ["pointerdown", "pointerup", "pointercancel"] as const) window.addEventListener(name, press, { capture: true, passive: true, signal: this.#listening.signal });
  }

  /** pdf.js drops the selection at every change of zoom or page; here selected words stay selected, with their bar. */
  clearSelection(): void {}

  _scrollUpdate(): void {
    const now = performance.now();
    const { scrollLeft, scrollTop, clientHeight } = this.container;
    const passed = now - this.#scrolledAt;
    this.#speed = passed < STILL_MS ? (Math.hypot(scrollLeft - this.#at[0], scrollTop - this.#at[1]) / Math.max(passed, 4) / clientHeight) * 1000 : 0;
    this.#at = [scrollLeft, scrollTop];
    this.#scrolledAt = now;
    super._scrollUpdate();
  }

  /** How long pdf.js must still draw nothing, in ms; 0 when it may draw. It waits while held, while the view moves too fast to read, while a mouse button moves the view (the right button, the scrollbar's thumb), and while two fingers pan it fast or pan a page whose sharp part is costly to draw (pan.ts, SLOW, SHARP_BUDGET_MS): a page being drawn stops at its next step and goes on when the wait ends. */
  #wait(): number {
    if (this.#held.size) return Infinity;
    const now = performance.now();
    const still = STILL_MS - (now - this.#scrolledAt);
    if (still <= 0) return 0;
    const panning = now - this.#pannedAt < STILL_MS && (this.#speed > SLOW || this.#sharpCost > SHARP_BUDGET_MS);
    return this.#pressed || panning || this.#speed > FAST ? still : 0;
  }

  /** The page has just moved the view itself, for two fingers on the trackpad. */
  panned(): void {
    this.#pannedAt = performance.now();
  }

  #draw(): void {
    this.renderingQueue?.renderHighestPriority(this._getVisiblePages());
  }

  #drawIn(ms: number): void {
    window.clearTimeout(this.#wake);
    if (Number.isFinite(ms)) this.#wake = window.setTimeout(() => this.#draw(), ms + 1);
  }

  /** While held for any reason (the pen is down, a zoom gesture runs) pdf.js draws nothing, so the pen or the gesture has the page's thread to itself. */
  hold(why: string, held: boolean): void {
    const was = this.#held.size;
    if (held) this.#held.add(why);
    else this.#held.delete(why);
    if (was && !this.#held.size) this.#draw();
  }

  stop(): void {
    window.clearTimeout(this.#wake);
    this.#listening.abort();
  }

  forceRendering(currentlyVisiblePages?: VisiblePages): boolean {
    const wait = this.#wait();
    if (wait) {
      this.#drawIn(wait);
      return false;
    }
    if (super.forceRendering(currentlyVisiblePages)) return true;
    const now = performance.now();
    const zoomed = now - this.#scaledAt;
    if (zoomed < QUIET_MS) {
      this.#drawIn(QUIET_MS - zoomed);
      return false;
    }
    let ahead = PAGES_AHEAD;
    const quiet = now - this.#scrolledAt;
    if (quiet < QUIET_MS) {
      ahead = this.spreadMode === SpreadMode.NONE ? 1 : 2;
      this.#drawIn(QUIET_MS - quiet);
    }
    const visible = currentlyVisiblePages ?? (this._getVisiblePages() as VisiblePages);
    if (!visible.first || !visible.last || !this.pdfDocument || !this._pages) return false;
    const box = this.container.getBoundingClientRect();
    /* On the first page the way on is down, on the last it is up, whichever way the view last moved (a paper just opened has often moved up a little while it was laid out). */
    const down = visible.first.id === 1 || (visible.last.id !== this.pagesCount && this.scroll.down);
    const step = down ? 1 : -1;
    const from = down ? visible.last.id : visible.first.id;
    for (let k = 1; k <= ahead; k++) {
      const view: PageView | undefined = this._pages[from + step * k - 1];
      if (!view) break;
      if (view.renderingState === RenderingStates.FINISHED) continue;
      const at = view.div.getBoundingClientRect();
      const away = down ? at.top - box.bottom : box.top - at.bottom;
      if (away > AHEAD_VIEWS * box.height) break;
      const pdf = this.pdfDocument;
      void (async () => {
        if (!view.pdfPage) view.setPdfPage(await pdf.getPage(view.id));
        this.renderingQueue?.renderView(view as never);
      })();
      return true;
    }
    return false;
  }
}

export type Viewer = {
  pdf: PDFDocumentProxy;
  viewer: ReadAheadViewer;
  bus: EventBus;
  links: PDFLinkService;
  find: PDFFindController;
  /** Stop or let go pdf.js's drawing of pages while the pen is down (ReadAheadViewer.hold). */
  hold: (held: boolean) => void;
  destroy: () => void;
};

export async function openViewer(container: HTMLDivElement, paper: string): Promise<Viewer> {
  const bus = new EventBus();
  const links = new PDFLinkService({ eventBus: bus, externalLinkTarget: 2 });
  const find = new PDFFindController({ eventBus: bus, linkService: links });
  const viewer = new ReadAheadViewer({
    container,
    eventBus: bus,
    linkService: links,
    findController: find,
    annotationMode: AnnotationMode.ENABLE,
    removePageBorders: true,
    enableAutoLinking: true,
    maxCanvasPixels: MAX_CANVAS_PIXELS,
    enableDetailCanvas: true,
    enableOptimizedPartialRendering: true,
    minDurationToUpdateCanvas: NEVER_HALF_DRAWN,
  });
  links.setViewer(viewer);
  reading.add(paper);
  const pdf = await load(paper).promise.catch((reason) => {
    reading.delete(paper);
    loading.delete(paper);
    throw reason;
  });
  const pictures = showPictures(container, paper, bus);
  bus.on("pagesinit", pictures.watch);
  viewer.setDocument(pdf);
  links.setDocument(pdf, null);
  return {
    pdf,
    viewer,
    bus,
    links,
    find,
    hold: (held) => viewer.hold("pen", held),
    destroy: () => {
      pictures.stop();
      viewer.stop();
      viewer.setDocument(null as unknown as PDFDocumentProxy);
      reading.delete(paper);
    },
  };
}

/* Every page within a screen and a half of the view shows its picture until pdf.js has drawn it (styles.css, `.pdfViewer .page::before`); a page jumped to, and its neighbours, at the moment of the jump. */
function showPictures(container: HTMLElement, paper: string, bus: EventBus) {
  const show = (div: HTMLElement) => {
    near.unobserve(div);
    if (!div.style.getPropertyValue("--pb-picture")) div.style.setProperty("--pb-picture", `url("${pictureUrl(paper, Number(div.dataset.pageNumber))}")`);
  };
  const near = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) if (entry.isIntersecting) show(entry.target as HTMLElement);
    },
    { root: container, rootMargin: "150% 0px" },
  );
  bus.on("pagechanging", ({ pageNumber }: { pageNumber: number }) => {
    for (let page = pageNumber - 1; page <= pageNumber + 1; page++) {
      const div = pageDiv(container, page);
      if (div) show(div);
    }
  });
  return {
    watch: () => {
      for (const div of container.querySelectorAll<HTMLElement>(".page[data-page-number]")) near.observe(div);
    },
    stop: () => near.disconnect(),
  };
}

export function pageDiv(container: HTMLElement, page: number): HTMLElement | null {
  return container.querySelector<HTMLElement>(`.page[data-page-number="${page}"]`);
}

/** One page per row, or two side by side: pages 1 and 2, then 3 and 4. */
export function setSpread(viewer: PDFViewer, two: boolean): void {
  viewer.spreadMode = two ? SpreadMode.ODD : SpreadMode.NONE;
}
