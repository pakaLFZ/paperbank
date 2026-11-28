import { CornerDownLeft } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { MarkdownEditor, type EditorHandle } from "../notes/MarkdownEditor";
import { AttachButton } from "../ui/AttachButton";
import { IconButton } from "../ui/controls";

/*
 * The comment box that opens the instant an area or a passage is chosen, in folio's manner: it floats with a lift,
 * Enter or Send sends at once (Shift+Enter starts a new line), Esc leaves the mark without a comment, and a press
 * anywhere else keeps what was typed (an empty box just closes).
 */
export function Composer({ initial, onDone }: { initial: string; onDone: (text: string | null) => void }) {
  const [text, setText] = useState(initial);
  const box = useRef<HTMLDivElement>(null);
  const editor = useRef<EditorHandle>(null);
  const latest = useRef(text);
  latest.current = text;
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    const away = (event: PointerEvent) => {
      if (event.button !== 0 || box.current?.contains(event.target as Node)) return;
      if ((event.target as HTMLElement).closest("[role=toolbar], [data-radix-popper-content-wrapper]")) return;
      done.current(latest.current.trim() ? latest.current : null);
    };
    window.addEventListener("pointerdown", away, true);
    return () => window.removeEventListener("pointerdown", away, true);
  }, []);

  return (
    <div
      ref={box}
      onPointerDown={(event) => event.stopPropagation()}
      onMouseUp={(event) => event.stopPropagation()}
      className="pointer-events-auto flex w-[min(340px,80vw)] items-end gap-2 rounded-[var(--radius-card)] bg-[var(--color-raised)] px-3 py-2.5 shadow-[var(--glass-lift)] animate-[rise_160ms_var(--ease)]"
    >
      <MarkdownEditor
        value={text}
        onChange={setText}
        onSubmit={() => onDone(latest.current.trim() ? latest.current : null)}
        onCancel={() => onDone(null)}
        placeholder="Comment in Markdown"
        autoFocus
        enterSends
        handle={editor}
        className="max-h-[40vh] min-w-0 flex-1 overflow-y-auto py-0.5"
      />
      <AttachButton editor={editor} />
      <IconButton label="Send" keys="Enter" className="size-7" onClick={() => onDone(latest.current.trim() ? latest.current : null)}>
        <CornerDownLeft size={14} strokeWidth={1.8} />
      </IconButton>
    </div>
  );
}
