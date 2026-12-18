import { Copy, Minus, Square, X } from "lucide-react";
import { useEffect, useState } from "react";
import { IconButton } from "./controls";
import { PLATFORM, watchMaximised, withWindow } from "./desktop";

/**
 * Windows: the minimise, maximise (restore) and close buttons, in the top-right corner of every page, in the same row
 * as the page's own top row and on its matte glass, drawn as every other icon button (same ink, stroke and hover). They
 * stand on the row's centre line: the row is 56 px over the Library, Topics, Notes and Settings and 40 px over the
 * reader. The window has no frame of its own (src-tauri/src/window.rs). Nothing on macOS, where the traffic lights are
 * the system's, or in a browser.
 */
export function WindowControls({ height }: { height: number }) {
  const [maximised, setMaximised] = useState(false);
  useEffect(() => watchMaximised(setMaximised), []);
  if (PLATFORM !== "windows") return null;
  return (
    <div className="fixed right-2 top-0 z-[60] flex items-center gap-0.5" style={{ height }} role="group" aria-label="Window">
      <IconButton label="Minimise" onClick={() => withWindow((w) => w.minimize())}>
        <Minus size={16} strokeWidth={1.6} />
      </IconButton>
      <IconButton label={maximised ? "Restore" : "Maximise"} onClick={() => withWindow((w) => w.toggleMaximize())}>
        {maximised ? <Copy size={14} strokeWidth={1.6} className="-scale-x-100" /> : <Square size={14} strokeWidth={1.6} />}
      </IconButton>
      <IconButton label="Close" onClick={() => withWindow((w) => w.close())}>
        <X size={16} strokeWidth={1.6} />
      </IconButton>
    </div>
  );
}
