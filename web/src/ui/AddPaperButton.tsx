import { useRef } from "react";
import { addPdfs } from "../library/inbox";
import { go } from "../nav";
import { Tip } from "./Tip";

/**
 * "Add paper", in the top row's left group after Library, Topics and Notes, in words like theirs (spec/library/layout.md):
 * the system's picker for PDF files, sent to the library shown as a drop is (library/inbox.ts). Its tip says dropping
 * PDFs on the Library does the same. From Topics or Notes it goes to the Library, where each file's progress shows.
 */
export function AddPaperButton({ onLibrary }: { onLibrary: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Tip label="Or drop PDFs on the Library">
        <button
          type="button"
          onClick={() => input.current?.click()}
          className="inline-flex h-8 items-center rounded-[var(--radius-control)] px-2.5 text-[13px] font-medium text-[var(--color-ink-faint)] transition-colors hover:bg-[var(--color-hover)] hover:text-[var(--color-ink)]"
        >
          Add paper
        </button>
      </Tip>
      <input
        ref={input}
        type="file"
        accept="application/pdf,.pdf"
        multiple
        hidden
        onChange={(event) => {
          const files = [...(event.target.files ?? [])].filter((file) => file.type === "application/pdf" || /\.pdf$/i.test(file.name));
          event.target.value = "";
          if (!files.length) return;
          addPdfs(files);
          if (!onLibrary) go("/");
        }}
      />
    </>
  );
}
