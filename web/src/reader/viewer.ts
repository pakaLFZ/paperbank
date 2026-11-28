import { AnnotationMode, getDocument, GlobalWorkerOptions, type PDFDocumentProxy } from "pdfjs-dist";
import { EventBus, PDFFindController, PDFLinkService, PDFViewer, RenderingStates, SpreadMode } from "pdfjs-dist/web/pdf_viewer.mjs";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { server } from "../api";

GlobalWorkerOptions.workerSrc = workerUrl;

/* A whole page at fit width on a 2x screen (about 8.4 million pixels) is one sharp canvas, drawn once. Zoomed past about 140 % of that, pdf.js draws a sharp canvas of the visible part only (its detail canvas), which it redraws on every scroll step, so text stays crisp at any zoom. */
const MAX_CANVAS_PIXELS = 2 ** 24;
/* Once the visible pages are drawn, pdf.js draws one more; this many are drawn ahead in the scroll direction, so reading on finds them ready. They fit pdf.js's cache of ten drawn pages. They are drawn only once scrolling and zooming have paused this long, so a fast scroll or a zoom draws nothing it does not show. */
const PAGES_AHEAD = 3;
const QUIET_MS = 150;

type PageView = { id: number; pdfPage: unknown; renderingState: number; setPdfPage: (page: unknown) => void };
type VisiblePages = { first?: { id: number }; last?: { id: number } };

class ReadAheadViewer extends PDFViewer {
  #movedAt = 0;
  #wake: number | undefined;

  constructor(options: ConstructorParameters<typeof PDFViewer>[0]) {
    super(options);
    this.eventBus.on("scalechanging", () => {
      this.#movedAt = performance.now();
    });
  }

  _scrollUpdate(): void {
    this.#movedAt = performance.now();
    super._scrollUpdate();
  }

  forceRendering(currentlyVisiblePages?: VisiblePages): boolean {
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
  const task = getDocument({
    url: server(`/pdf/${paper}`),
    enableHWA: true,
    cMapUrl: "/assets/pdfjs/cmaps/",
    cMapPacked: true,
    standardFontDataUrl: "/assets/pdfjs/standard_fonts/",
    wasmUrl: "/assets/pdfjs/wasm/",
    iccUrl: "/assets/pdfjs/iccs/",
  });
  const pdf = await task.promise;
  viewer.setDocument(pdf);
  links.setDocument(pdf, null);
  return {
    pdf,
    viewer,
    bus,
    links,
    find,
    destroy: () => {
      viewer.setDocument(null as unknown as PDFDocumentProxy);
      void task.destroy();
    },
  };
}

export function pageDiv(container: HTMLElement, page: number): HTMLElement | null {
  return container.querySelector<HTMLElement>(`.page[data-page-number="${page}"]`);
}

/** One page per row, or two side by side: pages 1 and 2, then 3 and 4. */
export function setSpread(viewer: PDFViewer, two: boolean): void {
  viewer.spreadMode = two ? SpreadMode.ODD : SpreadMode.NONE;
}
