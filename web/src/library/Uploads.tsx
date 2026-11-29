import { useEffect, useRef, useState } from "react";
import { toast } from "../ui/toast";
import { addPdfs, pdfsIn, useUploads, type Upload } from "./inbox";

const STATUS_TEXT: Record<Upload["status"], string> = {
  uploading: "",
  waiting: "Waiting",
  filing: "Filing",
  added: "Added",
  duplicate: "Already in the library",
  review: "In review",
  error: "Failed",
};

/** The PDFs being added: one row each, under its file name as dropped, with a grey fill that grows left to right as it uploads. */
export function Uploads() {
  const uploads = useUploads();
  if (!uploads.length) return null;
  return (
    <ul className="mt-6 flex flex-col gap-1" aria-label="Papers being added">
      {uploads.map((upload) => (
        <li key={upload.key} className="relative overflow-hidden rounded-[var(--radius-control)]">
          <div
            className="absolute inset-y-0 left-0 bg-[var(--color-hover)] transition-[width] duration-300 ease-out"
            style={{ width: `${Math.round(upload.sent * 100)}%` }}
            aria-hidden
          />
          <div className="relative flex items-baseline gap-4 px-3 py-2.5">
            <span className="min-w-0 flex-1 truncate text-[15px] text-[var(--color-ink)]">{upload.name}</span>
            <span className="shrink-0 text-[13px] tabular-nums text-[var(--color-ink-faint)]">
              {upload.status === "uploading" ? `${Math.round(upload.sent * 100)}%` : STATUS_TEXT[upload.status]}
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** While files are dragged over the page, a sheet says where they will go; dropping them adds every PDF among them, folders included. */
export function DropSheet() {
  const [over, setOver] = useState(false);
  const depth = useRef(0);

  useEffect(() => {
    const carriesFiles = (event: DragEvent) => Array.from(event.dataTransfer?.types ?? []).includes("Files");
    const enter = (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      depth.current++;
      setOver(true);
    };
    const leave = (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      depth.current = Math.max(0, depth.current - 1);
      if (!depth.current) setOver(false);
    };
    const hover = (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
    };
    const drop = (event: DragEvent) => {
      if (!carriesFiles(event) || !event.dataTransfer) return;
      event.preventDefault();
      depth.current = 0;
      setOver(false);
      void pdfsIn(event.dataTransfer).then((files) => {
        if (files.length) addPdfs(files);
        else toast("No PDF among the dropped files", "danger");
      });
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragleave", leave);
    window.addEventListener("dragover", hover);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("dragover", hover);
      window.removeEventListener("drop", drop);
    };
  }, []);

  if (!over) return null;
  return (
    <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-[color-mix(in_srgb,var(--color-canvas)_72%,transparent)] p-6 backdrop-blur-sm">
      <div className="glass rounded-[var(--radius-pane)] px-8 py-6 text-center animate-[rise_160ms_var(--ease)]">
        <p className="text-[16px] font-medium text-[var(--color-ink)]">Drop PDFs or folders to add them to the library</p>
      </div>
    </div>
  );
}
