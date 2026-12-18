import type { PDFDocumentProxy } from "pdfjs-dist";
import type { Box } from "./geometry";

/* A note's picture is drawn from the PDF itself, not copied from the screen: 4 pixels per PDF point (288 dpi) whatever the zoom, less only for an area so large that it would pass these limits. */
const PIXELS_PER_POINT = 4;
const LONGEST_SIDE = 3600;
const MOST_PIXELS = 7_000_000;

export type Ink = { paths: number[][][]; width: number; color: string };

/**
 * A PNG (data address) of one area of a page, exactly the box given (page fractions) plus `pad` on every side, drawn
 * by pdf.js on a canvas of its own with any pen strokes on top. Kept with area, pinned and pen notes. Null when the
 * page cannot be drawn.
 */
export async function shotOf(pdf: PDFDocumentProxy, pageNumber: number, box: Box, ink?: Ink, pad = 0): Promise<string | null> {
  try {
    const page = await pdf.getPage(pageNumber);
    const base = page.getViewport({ scale: 1 });
    const [x0, y0, x1, y1] = [Math.max(0, box[0] - pad), Math.max(0, box[1] - pad), Math.min(1, box[2] + pad), Math.min(1, box[3] + pad)];
    const width = Math.max(2, (x1 - x0) * base.width);
    const height = Math.max(2, (y1 - y0) * base.height);
    const scale = Math.min(PIXELS_PER_POINT, LONGEST_SIDE / Math.max(width, height), Math.sqrt(MOST_PIXELS / (width * height)));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(8, Math.round(width * scale));
    canvas.height = Math.max(8, Math.round(height * scale));
    const viewport = page.getViewport({ scale, offsetX: -x0 * base.width * scale, offsetY: -y0 * base.height * scale });
    await page.render({ canvas, viewport }).promise;
    if (ink) drawInk(canvas, ink, base.width * scale, base.height * scale, x0, y0);
    return await pngOf(canvas);
  } catch {
    return null;
  }
}

function drawInk(canvas: HTMLCanvasElement, ink: Ink, pageWidth: number, pageHeight: number, x0: number, y0: number): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.strokeStyle = ink.color;
  ctx.lineWidth = ink.width * pageWidth;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const path of ink.paths) {
    ctx.beginPath();
    path.forEach(([x, y], k) => {
      const px = (x - x0) * pageWidth;
      const py = (y - y0) * pageHeight;
      if (k === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
  }
}

/* The PNG is encoded off the page's thread, so taking it holds up no frame. */
function pngOf(canvas: HTMLCanvasElement): Promise<string | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => {
      if (!blob) return resolve(null);
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    }, "image/png");
  });
}
