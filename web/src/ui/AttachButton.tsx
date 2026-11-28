import { Paperclip } from "lucide-react";
import { useRef, type RefObject } from "react";
import type { EditorHandle } from "../notes/MarkdownEditor";
import { IconButton } from "./controls";

/** Choose files for the comment beside it; pasting or dropping files into the comment does the same. */
export function AttachButton({ editor }: { editor: RefObject<EditorHandle | null> }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <IconButton label="Attach files" className="size-7" onClick={() => input.current?.click()}>
        <Paperclip size={14} strokeWidth={1.8} />
      </IconButton>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          if (files.length) editor.current?.attach(files);
          event.target.value = "";
        }}
      />
    </>
  );
}
