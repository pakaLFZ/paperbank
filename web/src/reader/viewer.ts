import { AnnotationMode, getDocument, GlobalWorkerOptions, PDFWorker, type PDFDocumentLoadingTask, type PDFDocumentProxy } from "pdfjs-dist";
import { EventBus, PDFFindController, PDFLinkService, PDFViewer, RenderingStates, SpreadMode } from "pdfjs-dist/web/pdf_viewer.mjs";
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

/* A whole page at fit width on a 2x screen (about 8.4 million pixels) is one sharp canvas, drawn once. Zoomed past about 140 % of that, pdf.js draws a sharp canvas of the visible part only (its detail canvas), which it redraws on every scroll step, so text stays crisp at any zoom. */
const MAX_CANVAS_PIXELS = 2 ** 24;
/* Once the visible pages are drawn, pdf.js draws one more; this many are drawn ahead in the scroll direction, so reading on finds them ready. They fit pdf.js's cache of ten drawn pages. They are drawn only once scrolling and zooming have paused this long, so a fast scroll or a zoom draws nothing it does not show. */
const PAGES_AHEAD = 3;
const QUIET_MS = 150;

type PageView = { id: number; pdfPage: unknown; renderingState: number; setPdfPage: (page: unknown) => void };
type VisiblePages = { first?: { id: number }; last?: { id: number } };

class ReadAheadViewer extends PDFViewer {
  #movedAt = 0;
  #held = false;
  #wake: number | undefined;

  constructor(options: ConstructorParameters<typeof PDFViewer>[0]) {
    super(options);
    this.eventBus.on("scalechanging", () => {
      this.#movedAt = performance.now();
    });
    const queue = this.renderingQueue;
    if (queue) {
      const highest = queue.isHighestPriority.bind(queue);
      queue.isHighestPriority = (view) => !this.#held && highest(view);
    }
  }

  _scrollUpdate(): void {
    this.#movedAt = performance.now();
    super._scrollUpdate();
  }

  /** While held (the pen is down) pdf.js draws nothing, so the pen has the page's thread to itself: a page being drawn stops at its next step, and goes on when the hold ends. */
  hold(held: boolean): void {
    if (this.#held === held) return;
    this.#held = held;
    if (!held) this.renderingQueue?.renderHighestPriority(this._getVisiblePages());
  }

  forceRendering(currentlyVisiblePages?: VisiblePages): boolean {
    if (this.#held) return false;
    if (super.forceRendering(currentlyVisiblePages)) return true;
    const quiet = performance.now() - this.#movedAt;
    if (quiet < QUIET_MS) {
      window.clearTimeout(this.#wake);
      this.#wake = window.setTimeout(() => this.renderingQueue?.renderHighestPriority(this._getVisiblePages()), QUIET_MS - quiet);
      return false;
    }
    const visible = currentlyVisiblePages ?? (this._getVisiblePages() as VisiblePages);
    if (!visible.first || !visible.last || !this.pdfDocument || !this._pages) return false;
    const step = this.scroll.down ? 1 : -1;
    const from = this.scroll.down ? visible.last.id : visible.first.id;
    for (let k = 1; k <= PAGES_AHEAD; k++) {
      const view: PageView | undefined = this._pages[from + step * k - 1];
      if (!view || view.renderingState === RenderingStates.FINISHED) continue;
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
  viewer: PDFViewer;
  bus: EventBus;
  links: PDFLinkService;
  find: PDFFindController;
  /** Stop or let go pdf.js's drawing of pages (ReadAheadViewer.hold). */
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
    hold: (held) => viewer.hold(held),
    destroy: () => {
      pictures.stop();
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
