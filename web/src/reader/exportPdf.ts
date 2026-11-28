import { PDFDocument, PDFHexString, PDFString, type PDFPage } from "pdf-lib";
import { server, type Note } from "../api";

/*
 * A copy of the paper with the reader's marks written in as standard PDF annotations (Highlight, Underline, Ink,
 * FreeText, Square, Text), each carrying its comment and thread, so any PDF reader shows them. The library's own
 * PDF is never changed: its bytes are its identity.
 */

function rgb(color: string): number[] {
  const value = parseInt(color.slice(1), 16);
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

function contents(note: Note): string {
  const parts = [note.body.trim()];
  for (const message of note.messages ?? []) parts.push(`${message.author}: ${message.body.trim()}`);
  if (note.tags.length) parts.push(note.tags.map((t) => `#${t}`).join(" "));
  return parts.filter(Boolean).join("\n\n");
}

function place(page: PDFPage) {
  const box = page.getCropBox();
  return {
    x: (fx: number) => box.x + fx * box.width,
    y: (fy: number) => box.y + box.height - fy * box.height,
    width: box.width,
    height: box.height,
  };
}

export async function exportWithMarks(paper: string, notes: Note[]): Promise<Blob> {
  const bytes = await fetch(server(`/pdf/${paper}`)).then((answer) => answer.arrayBuffer());
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const pages = doc.getPages();
  for (const note of notes) {
    const page = pages[note.page - 1];
    if (!page) continue;
    const at = place(page);
    const a = note.anchor;
    const base: Record<string, unknown> = {
      Type: "Annot",
      C: rgb(note.color),
      Contents: PDFHexString.fromText(contents(note)),
      T: PDFHexString.fromText("paperbank"),
      NM: PDFHexString.fromText(note.id),
      F: 4,
    };
    let dict: Record<string, unknown> | null = null;
    if ((note.kind === "highlight" || note.kind === "underline") && a.rects?.length) {
      const quads: number[] = [];
      for (const [x0, y0, x1, y1] of a.rects) {
        quads.push(at.x(x0), at.y(y0), at.x(x1), at.y(y0), at.x(x0), at.y(y1), at.x(x1), at.y(y1));
      }
      const xs = a.rects.flatMap((r) => [at.x(r[0]), at.x(r[2])]);
      const ys = a.rects.flatMap((r) => [at.y(r[1]), at.y(r[3])]);
      dict = {
        ...base,
        Subtype: note.kind === "highlight" ? "Highlight" : "Underline",
        Rect: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
        QuadPoints: quads,
        CA: note.kind === "highlight" ? 0.5 : 1,
      };
    } else if (note.kind === "ink" && a.paths?.length) {
      const inkList = a.paths.map((path) => path.flatMap(([x, y]) => [at.x(x), at.y(y)]));
      const xs = inkList.flatMap((p) => p.filter((_, k) => k % 2 === 0));
      const ys = inkList.flatMap((p) => p.filter((_, k) => k % 2 === 1));
      dict = {
        ...base,
        Subtype: "Ink",
        Rect: [Math.min(...xs) - 2, Math.min(...ys) - 2, Math.max(...xs) + 2, Math.max(...ys) + 2],
        InkList: inkList,
        BS: { W: (a.width ?? 0.003) * at.width },
      };
    } else if ((note.kind === "region" || note.kind === "text") && a.box) {
      const rect = [at.x(a.box[0]), at.y(a.box[3]), at.x(a.box[2]), at.y(a.box[1])];
      dict =
        note.kind === "region"
          ? { ...base, Subtype: "Square", Rect: rect, BS: { W: 1.5 } }
          : {
              ...base,
              Subtype: "FreeText",
              Rect: rect,
              DA: PDFString.of(`/Helv ${((a.size ?? 0.014) * at.height).toFixed(1)} Tf ${rgb(note.color).map((v) => v.toFixed(3)).join(" ")} rg`),
            };
    } else if (note.kind === "note" && a.point) {
      const [x, y] = [at.x(a.point[0]), at.y(a.point[1])];
      dict = { ...base, Subtype: "Text", Rect: [x - 10, y - 10, x + 10, y + 10], Name: "Comment", Open: false };
    }
    if (!dict) continue;
    page.node.addAnnot(doc.context.register(doc.context.obj(dict as never)));
  }
  const saved = await doc.save();
  return new Blob([saved as BlobPart], { type: "application/pdf" });
}

export function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}
