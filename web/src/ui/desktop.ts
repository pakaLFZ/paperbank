/*
 * The desktop shell (Tauri v2, src-tauri/): its window and its platform. In a browser none of this runs.
 * The page draws its own title row: on Windows the window has no frame and the minimise, maximise and close buttons
 * stand at the right end of the top row; on macOS the traffic lights stand at its left end. The space they take is
 * two CSS variables, --pb-caption-left and --pb-caption-right, which the top rows keep clear.
 */
import { DESKTOP } from "../api";
import { kept } from "../settings/registry";

export type Platform = "windows" | "macos" | "other";

export const PLATFORM: Platform = !DESKTOP ? "other" : /Mac/.test(navigator.userAgent) ? "macos" : /Windows/.test(navigator.userAgent) ? "windows" : "other";

/** Width of the minimise, maximise and close buttons on Windows (three 46 px buttons, flush with the edge, as Windows draws them), and of the traffic lights on macOS. */
export const CAPTION_RIGHT = PLATFORM === "windows" ? 138 : 0;
export const CAPTION_LEFT = PLATFORM === "macos" ? 82 : 0;

if (DESKTOP) {
  const root = document.documentElement.style;
  root.setProperty("--pb-caption-right", `${CAPTION_RIGHT}px`);
  root.setProperty("--pb-caption-left", `${CAPTION_LEFT}px`);
  document.documentElement.dataset.desktop = PLATFORM;
}

/* macOS hides the traffic lights in full screen, so the row's left end comes back to the window's edge then, matching the right end. */
if (PLATFORM === "macos") {
  void appWindow().then(async (window) => {
    const fit = async () => {
      const full = await window.isFullscreen();
      document.documentElement.style.setProperty("--pb-caption-left", `${full ? 0 : CAPTION_LEFT}px`);
    };
    await fit();
    // The window still says it is full screen while it shrinks, and sends no resize once it is not.
    let settling: ReturnType<typeof setTimeout>[] = [];
    await window.onResized(() => {
      settling.forEach(clearTimeout);
      settling = [0, 300, 900, 2000].map((wait) => setTimeout(() => void fit(), wait));
    });
  });
}

type AppWindow = Awaited<ReturnType<typeof appWindow>>;

/** The app's window; loaded only in the desktop app, so the browser build never calls Tauri. */
async function appWindow() {
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  return getCurrentWindow();
}

/** Run one action on the window; nothing in a browser. */
export function withWindow(action: (window: AppWindow) => Promise<unknown>): void {
  if (DESKTOP) void appWindow().then(action).catch(() => undefined);
}

/** One more reader window, at `path` (the Library when none); nothing in a browser. */
export function newWindow(path?: string): void {
  if (!DESKTOP) return;
  void import("@tauri-apps/api/core").then(({ invoke }) => invoke("new_window", { path: path ?? null })).catch(() => undefined);
}

/* The window the reader used last leads: it alone follows an agent's "open this paper". Each window writes its label when it gets focus. */
const LEAD = kept.leadWindow.key;
let label: string | null = null;
if (DESKTOP) {
  void appWindow().then((window) => {
    label = window.label;
    if (document.hasFocus()) lead();
  });
  window.addEventListener("focus", () => lead());
  window.addEventListener("pagehide", () => {
    try {
      if (label && localStorage.getItem(LEAD) === label) localStorage.removeItem(LEAD);
    } catch {
      /* nothing kept */
    }
  });
}

function lead(): void {
  try {
    if (label) localStorage.setItem(LEAD, label);
  } catch {
    /* a window that cannot store leads anyway */
  }
}

/** Whether this window is the one used last; with none recorded (it closed), the main window is. */
export function leads(): boolean {
  try {
    const now = localStorage.getItem(LEAD);
    return now ? now === label : label === "main" || document.hasFocus();
  } catch {
    return true;
  }
}

/** Hear whether the window is maximised, now and on every resize; returns the unsubscribe. */
export function watchMaximised(onChange: (maximised: boolean) => void): () => void {
  if (!DESKTOP) return () => undefined;
  let stop: (() => void) | null = null;
  let gone = false;
  void appWindow().then(async (window) => {
    onChange(await window.isMaximized());
    const unlisten = await window.onResized(async () => onChange(await window.isMaximized()));
    if (gone) unlisten();
    else stop = unlisten;
  });
  return () => {
    gone = true;
    stop?.();
  };
}

/**
 * Windows app: a touchpad pinch reaches the page as Ctrl + wheel (window.rs turns WebView2's pinch zoom on for it).
 * The reader and the Topics map zoom by it; anywhere else it is held back, so the whole window never zooms.
 */
export function holdWindowZoom(): void {
  if (PLATFORM !== "windows") return;
  window.addEventListener("wheel", (event) => event.ctrlKey && event.preventDefault(), { passive: false });
}
