import type { PDFDocumentProxy } from "pdfjs-dist";

/*
 * Where an internal link (a citation [12], "Fig. 3", "Eq. 4") points, drawn as a strip of its page, so the reader
 * sees the reference without leaving the line they are on (Sioyek's smart jump and ScholarPhi's in-place
 * definitions, done with the PDF's own link targets).
 */

type Ref = { num: number; gen: number };

export async function resolveTarget(pdf: PDFDocumentProxy, hash: string): Promise<{ page: number; top: number | null } | null> {
  let text: string;
  try {
    text = unescape(hash.replace(/^#/, ""));
  } catch {
    return null;
  }
  let dest: unknown[] | null = null;
  if (text.startsWith("[")) {
    try {
      dest = JSON.parse(text);
    } catch {
      return null;
    }
  } else if (text) {
    dest = (await pdf.getDestination(text)) as unknown[] | null;
  }
  if (!dest || !dest.length) return null;
  const target = dest[0];
  const index = typeof target === "number" ? target : await pdf.getPageIndex(target as Ref);
  const mode = (dest[1] as { name?: string } | undefined)?.name;
  let top: number | null = null;
  if (mode === "XYZ" && typeof dest[3] === "number") top = dest[3];
  if ((mode === "FitH" || mode === "FitBH") && typeof dest[2] === "number") top = dest[2];
  if (mode === "FitR" && typeof dest[5] === "number") top = dest[5];
  return { page: index + 1, top };
}

const cache = new Map<string, string>();

/** A data URL of the target's page from its top coordinate down, as wide as `width` CSS pixels. */
export async function peekImage(pdf: PDFDocumentProxy, page: number, top: number | null, width: number): Promise<string> {
  const key = `${page}:${top}:${width}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const proxy = await pdf.getPage(page);
  const base = proxy.getViewport({ scale: 1 });
  const ratio = window.devicePixelRatio || 1;
  const viewport = proxy.getViewport({ scale: (width / base.width) * ratio });
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  await proxy.render({ canvas, viewport }).promise;
  const stripHeight = Math.round(260 * ratio);
  let y = 0;
  if (top !== null) {
    const [, vy] = viewport.convertToViewportPoint(0, top);
    y = Math.max(0, Math.min(canvas.height - stripHeight, vy - 14 * ratio));
  }
  const out = document.createElement("canvas");
  out.width = canvas.width;
  out.height = top === null ? canvas.height : Math.min(stripHeight, canvas.height);
  out.getContext("2d")!.drawImage(canvas, 0, y, out.width, out.height, 0, 0, out.width, out.height);
  const url = out.toDataURL("image/png");
  cache.set(key, url);
  return url;
}
