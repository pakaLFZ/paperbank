import { AnnotationMode, getDocument, GlobalWorkerOptions, type PDFDocumentProxy } from "pdfjs-dist";
import { EventBus, PDFFindController, PDFLinkService, PDFViewer, SpreadMode } from "pdfjs-dist/web/pdf_viewer.mjs";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { server } from "../api";

GlobalWorkerOptions.workerSrc = workerUrl;

/* A page's whole canvas stays small enough to redraw quickly while zooming; past it, pdf.js draws a sharp canvas of
   the visible part only (its detail canvas), so text stays crisp at any zoom. */
const MAX_CANVAS_PIXELS = 2 ** 23;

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
  const viewer = new PDFViewer({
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
