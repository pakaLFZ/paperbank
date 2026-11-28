import type { CompletionContext, CompletionResult } from "@codemirror/autocomplete";
import type { EditorView } from "@codemirror/view";
import { api, uploadFile } from "../api";

/*
 * What a comment can carry besides words: a paper named with @ (a link to it in the reader) and attached files
 * (images show in place). A file goes into the text the moment it is chosen, under a local address, and the
 * upload replaces that address when it lands; a note saved before then waits for it (api.ts).
 */

export function mentionHref(paper: string): string {
  return `/read/${paper}`;
}

/** "@" at a word's start searches the library: titles, authors, the full text. Picking one writes [@Label](/read/id). */
export async function paperMentions(context: CompletionContext): Promise<CompletionResult | null> {
  const typed = context.matchBefore(/@[^\s@[\]()]*/);
  if (!typed) return null;
  const before = typed.from > 0 ? context.state.sliceDoc(typed.from - 1, typed.from) : "";
  if (before && !/\s|\(|\[/.test(before)) return null;
  const found = await api.library(typed.text.slice(1));
  if (context.aborted) return null;
  const options = [];
  for (const paper of found.papers.slice(0, 12)) {
    options.push({
      label: `@${paper.label}`,
      detail: paper.title,
      apply: `[@${paper.label}](${mentionHref(paper.id)})`,
    });
  }
  return { from: typed.from, options, filter: false };
}

/** Puts the files into the text at the cursor at once; each upload swaps in the file's lasting address. */
export function insertFiles(view: EditorView, files: File[]): void {
  const pieces: string[] = [];
  for (const file of files) {
    const local = uploadFile(file);
    pieces.push(file.type.startsWith("image/") ? `![${file.name}](${local.address})` : `[${file.name}](${local.address})`);
    void local.saved.then((url) => {
      if (!view.dom.isConnected) return;
      const text = view.state.doc.toString();
      const at = text.indexOf(local.address);
      if (at >= 0) view.dispatch({ changes: { from: at, to: at + local.address.length, insert: url } });
    });
  }
  const { from, to } = view.state.selection.main;
  const lead = from > 0 && view.state.sliceDoc(from - 1, from) !== "\n" ? "\n" : "";
  const insert = `${lead}${pieces.join("\n")}\n`;
  view.dispatch({ changes: { from, to, insert }, selection: { anchor: from + insert.length } });
  view.focus();
}
