import { useEffect, useState } from "react";
import { PLATFORM, watchMaximised, withWindow } from "./desktop";

/* The glyphs Windows draws its own caption buttons with (Segoe Fluent Icons on Windows 11, Segoe MDL2 Assets on 10). */
const GLYPH = { minimise: "\uE921", maximise: "\uE922", restore: "\uE923", close: "\uE8BB" } as const;

/**
 * Windows: the minimise, maximise (restore) and close buttons in the top-right corner of every page, drawn as Windows
 * draws them: 46 px wide, the row's full 40 px high, flush with the window's edge, the system's glyphs at 10 px, a
 * faint fill on hover and red with a white cross for close (styles.css, .pb-caption). The page's top row keeps their
 * width clear (CAPTION_RIGHT) and centres its own buttons on the same line. The window has no frame of its own
 * (src-tauri/src/window.rs). Nothing on macOS, where the traffic lights are the system's, or in a browser.
 */
export function WindowControls({ height }: { height: number }) {
  const [maximised, setMaximised] = useState(false);
  useEffect(() => watchMaximised(setMaximised), []);
  if (PLATFORM !== "windows") return null;
  return (
    <div className="pb-caption fixed right-0 top-0 z-[60] flex" style={{ height }} role="group" aria-label="Window">
      <button type="button" aria-label="Minimise" title="Minimise" onClick={() => withWindow((w) => w.minimize())}>
        {GLYPH.minimise}
      </button>
      <button type="button" aria-label={maximised ? "Restore" : "Maximise"} title={maximised ? "Restore down" : "Maximise"} onClick={() => withWindow((w) => w.toggleMaximize())}>
        {maximised ? GLYPH.restore : GLYPH.maximise}
      </button>
      <button type="button" aria-label="Close" title="Close" data-close onClick={() => withWindow((w) => w.close())}>
        {GLYPH.close}
      </button>
    </div>
  );
}
