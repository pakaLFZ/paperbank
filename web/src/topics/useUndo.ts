import { useCallback, useEffect, useRef } from "react";
import { dismiss, toast } from "../ui/toast";

/** Say what an edit did and how to take it back. */
export type Undoable = (said: string, takeBack: () => Promise<unknown>) => void;

export function typing(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && Boolean(target.closest("input, textarea, [contenteditable=true]"));
}

/** The one line of edits of the Topics page, of its folders and of its links: each can be taken back from its message or by Ctrl+Z; only the last edit's message stands, so edits are always taken back in turn. */
export function useUndo(): Undoable {
  const undos = useRef<(() => void)[]>([]);
  const message = useRef<number | null>(null);

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "z" || !(event.ctrlKey || event.metaKey) || event.shiftKey || typing(event.target)) return;
      const last = undos.current.at(-1);
      if (!last) return;
      event.preventDefault();
      last();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  return useCallback((said, takeBack) => {
    const undo = () => {
      if (undos.current.at(-1) !== undo) return;
      undos.current.pop();
      if (message.current !== null) dismiss(message.current);
      takeBack().catch((reason: Error) => toast(reason.message, "danger"));
    };
    undos.current.push(undo);
    if (message.current !== null) dismiss(message.current);
    message.current = toast(said, "plain", { label: "Undo", run: undo });
  }, []);
}
