import { autocompletion } from "@codemirror/autocomplete";
import { defaultKeymap, history, historyKeymap, insertNewlineAndIndent } from "@codemirror/commands";
import { markdown } from "@codemirror/lang-markdown";
import { syntaxTree } from "@codemirror/language";
import { EditorState, RangeSetBuilder, type Range } from "@codemirror/state";
import {
  Decoration,
  EditorView,
  keymap,
  placeholder as placeholderExt,
  ViewPlugin,
  WidgetType,
  type DecorationSet,
  type ViewUpdate,
} from "@codemirror/view";
import { useEffect, useRef, type RefObject } from "react";
import { server } from "../api";
import { insertFiles, paperMentions } from "./attach";
import { renderMath } from "./markdown";

/*
 * Markdown that previews itself while it is written: away from the cursor's line the marks (#, **, _, `)
 * fold away and the text takes its style; $...$ turns into typeset math. The stored text stays plain Markdown.
 */

const HIDDEN_MARKS = new Set(["HeaderMark", "EmphasisMark", "CodeMark", "LinkMark", "QuoteMark"]);
const STYLES: Record<string, string> = {
  ATXHeading1: "pb-h1",
  ATXHeading2: "pb-h2",
  ATXHeading3: "pb-h3",
  StrongEmphasis: "pb-strong",
  Emphasis: "pb-em",
  InlineCode: "pb-code",
  Link: "pb-link",
  Blockquote: "pb-quote",
};

class MathWidget extends WidgetType {
  constructor(readonly tex: string, readonly display: boolean) {
    super();
  }
  eq(other: MathWidget) {
    return other.tex === this.tex && other.display === this.display;
  }
  toDOM() {
    const span = document.createElement("span");
    span.innerHTML = renderMath(this.tex, this.display);
    return span;
  }
}

class ImageWidget extends WidgetType {
  constructor(readonly src: string, readonly alt: string) {
    super();
  }
  eq(other: ImageWidget) {
    return other.src === this.src;
  }
  toDOM() {
    const image = document.createElement("img");
    image.src = server(this.src);
    image.alt = this.alt;
    image.className = "pb-image";
    return image;
  }
}

function cursorLines(view: EditorView): Set<number> {
  const lines = new Set<number>();
  if (!view.hasFocus) return lines;
  for (const range of view.state.selection.ranges) {
    const first = view.state.doc.lineAt(range.from).number;
    const last = view.state.doc.lineAt(range.to).number;
    for (let line = first; line <= last; line++) lines.add(line);
  }
  return lines;
}

function build(view: EditorView): DecorationSet {
  const active = cursorLines(view);
  const found: Range<Decoration>[] = [];
  const doc = view.state.doc;
  for (const { from, to } of view.visibleRanges) {
    syntaxTree(view.state).iterate({
      from,
      to,
      enter(node) {
        const style = STYLES[node.name];
        if (style && node.to > node.from) {
          found.push(Decoration.mark({ class: style }).range(node.from, node.to));
        }
        if (node.name === "Image" && !active.has(doc.lineAt(node.from).number)) {
          const url = node.node.getChild("URL");
          const label = /^!\[([^\]]*)\]/.exec(doc.sliceString(node.from, node.to));
          if (url) found.push(Decoration.replace({ widget: new ImageWidget(doc.sliceString(url.from, url.to), label?.[1] ?? "") }).range(node.from, node.to));
          return false;
        }
        if (HIDDEN_MARKS.has(node.name) && !active.has(doc.lineAt(node.from).number)) {
          let end = node.to;
          if (node.name === "HeaderMark" && doc.sliceString(end, end + 1) === " ") end += 1;
          if (end > node.from) found.push(Decoration.replace({}).range(node.from, end));
        }
        if (node.name === "URL" && node.node.parent?.name === "Link" && !active.has(doc.lineAt(node.from).number)) {
          const open = node.from - 1;
          found.push(Decoration.replace({}).range(open, node.to + 1));
        }
      },
    });
    for (let line = doc.lineAt(from).number; line <= doc.lineAt(to).number; line++) {
      if (active.has(line)) continue;
      const text = doc.line(line);
      const math = /\$\$([^$]+)\$\$|\$([^$\s](?:[^$]*[^$\s])?)\$/g;
      let match: RegExpExecArray | null;
      while ((match = math.exec(text.text))) {
        const start = text.from + match.index;
        const display = match[1] !== undefined;
        found.push(
          Decoration.replace({ widget: new MathWidget(display ? match[1] : match[2], display) }).range(
            start,
            start + match[0].length,
          ),
        );
      }
    }
  }
  found.sort((a, b) => a.from - b.from || a.value.startSide - b.value.startSide);
  const builder = new RangeSetBuilder<Decoration>();
  let lastReplaceEnd = -1;
  for (const range of found) {
    const replaces = (range.value.spec as { widget?: unknown; class?: string }).class === undefined;
    if (replaces) {
      if (range.from < lastReplaceEnd) continue;
      lastReplaceEnd = range.to;
    }
    builder.add(range.from, range.to, range.value);
  }
  return builder.finish();
}

const livePreview = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = build(view);
    }
    update(update: ViewUpdate) {
      if (update.docChanged || update.selectionSet || update.viewportChanged || update.focusChanged) {
        this.decorations = build(update.view);
      }
    }
  },
  { decorations: (plugin) => plugin.decorations },
);

const look = EditorView.theme({
  ".pb-h1": { fontSize: "1.2em", fontWeight: "600" },
  ".pb-h2": { fontSize: "1.1em", fontWeight: "600" },
  ".pb-h3": { fontWeight: "600" },
  ".pb-strong": { fontWeight: "600" },
  ".pb-em": { fontStyle: "italic" },
  ".pb-code": {
    fontFamily: "var(--font-mono)",
    fontSize: "0.88em",
    background: "var(--color-whisper)",
    borderRadius: "4px",
    padding: "0.1em 0.2em",
  },
  ".pb-link": { textDecoration: "underline", textUnderlineOffset: "2px", textDecorationColor: "var(--color-line)" },
  ".pb-quote": { color: "var(--color-ink-muted)" },
  ".cm-scroller": { fontFamily: "var(--font-sans)", lineHeight: "1.55" },
  ".pb-image": { display: "block", maxWidth: "100%", maxHeight: "180px", borderRadius: "6px", margin: "4px 0" },
  ".cm-tooltip.cm-tooltip-autocomplete": {
    background: "var(--color-raised)",
    border: "1px solid var(--glass-edge)",
    borderRadius: "10px",
    boxShadow: "var(--glass-lift)",
    padding: "4px",
  },
  ".cm-tooltip-autocomplete > ul": { fontFamily: "var(--font-sans)", maxWidth: "min(420px, 80vw)" },
  ".cm-tooltip-autocomplete > ul > li": { borderRadius: "6px", padding: "4px 8px !important" },
  ".cm-tooltip-autocomplete > ul > li[aria-selected]": { background: "var(--color-hover)", color: "var(--color-ink)" },
  ".cm-completionDetail": { marginLeft: "8px", color: "var(--color-ink-faint)", fontStyle: "normal" },
});

/** Lets a button beside the editor put files into it. */
export type EditorHandle = { attach: (files: File[]) => void };

export function MarkdownEditor({ value, onChange, onSubmit, onCancel, placeholder, autoFocus, className, enterSends = false, handle }: {
  value: string;
  onChange: (value: string) => void;
  onSubmit?: () => void;
  /** Enter sends and Shift+Enter starts a new line, as in a chat box; otherwise Ctrl+Enter sends. */
  enterSends?: boolean;
  onCancel?: () => void;
  placeholder?: string;
  autoFocus?: boolean;
  className?: string;
  handle?: RefObject<EditorHandle | null>;
}) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const handlers = useRef({ onChange, onSubmit, onCancel, enterSends });
  handlers.current = { onChange, onSubmit, onCancel, enterSends };

  useEffect(() => {
    const keys = keymap.of([
      { key: "Mod-Enter", run: () => (handlers.current.onSubmit?.(), true) },
      { key: "Enter", run: () => (handlers.current.enterSends ? (handlers.current.onSubmit?.(), true) : false) },
      { key: "Shift-Enter", run: insertNewlineAndIndent },
      { key: "Escape", run: () => (handlers.current.onCancel?.(), Boolean(handlers.current.onCancel)) },
      ...defaultKeymap,
      ...historyKeymap,
    ]);
    const editor = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: value,
        extensions: [
          history(),
          autocompletion({ override: [paperMentions], icons: false }),
          keys,
          markdown(),
          livePreview,
          look,
          EditorView.lineWrapping,
          EditorView.domEventHandlers({
            paste: (event, editorView) => {
              const files = Array.from(event.clipboardData?.files ?? []);
              if (!files.length) return false;
              event.preventDefault();
              insertFiles(editorView, files);
              return true;
            },
            drop: (event, editorView) => {
              const files = Array.from(event.dataTransfer?.files ?? []);
              if (!files.length) return false;
              event.preventDefault();
              insertFiles(editorView, files);
              return true;
            },
          }),
          placeholderExt(placeholder ?? "Write a comment"),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) handlers.current.onChange(update.state.doc.toString());
          }),
        ],
      }),
    });
    view.current = editor;
    if (handle) handle.current = { attach: (files) => insertFiles(editor, files) };
    if (autoFocus) requestAnimationFrame(() => editor.focus());
    return () => editor.destroy();
    // The editor owns its text after mount; outside changes come through the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const editor = view.current;
    if (!editor) return;
    const now = editor.state.doc.toString();
    if (now === value) return;
    if (value.endsWith(now)) {
      /* Words put before the ones being written: the cursor stays where it was among them. */
      const changes = editor.state.changes({ from: 0, insert: value.slice(0, value.length - now.length) });
      editor.dispatch({ changes, selection: editor.state.selection.map(changes, 1) });
    } else editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: value } });
  }, [value]);

  return <div ref={host} className={className} />;
}
