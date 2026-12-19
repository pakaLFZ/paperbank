import { useEffect } from "react";
import { DESKTOP, onNoteEvent } from "../api";
import { go } from "../nav";
import { PLATFORM, leads, newWindow, withWindow } from "./desktop";
import { kept } from "../settings/registry";

declare global {
  interface Window {
    /** The desktop shell's way in: a deep link (paperbank://read/<id>?page=N) or a link opened in a new window lands here. */
    __PAPERBANK_GO__?: (path: string) => void;
  }
}

/** Only the reader's own addresses are followed: the Library, Notes, Topics, Settings, or a paper. */
export function appAddress(path: string): boolean {
  return /^\/(read\/[0-9a-f]+(\?[^#]*)?|notes(\?[^#]*)?|topics(\?[^#]*)?|settings)?$/.test(path);
}

function follow(path: string): void {
  if (!appAddress(path)) return;
  go(path);
  withWindow(async (window) => {
    await window.unminimize();
    await window.setFocus();
  });
}

/**
 * The desktop app goes where an agent sends it: `paperbank open <id> [--page N] [--note ID]` with the app connected
 * is a "navigate" event on the server's stream, and the window used last follows it and comes to the front (the
 * other windows stay where they are). Ctrl+N opens another window on the Library; on macOS File > New Window (Cmd+N) in the menu bar does (src-tauri/src/lib.rs). In a browser it does nothing.
 */
/** Where the window used last stands (path and query); the app's first window starts there (src-tauri/src/window.rs). */
const PLACE = kept.lastPlace.key;

export function Navigator() {
  useEffect(() => {
    if (!DESKTOP) return;
    window.__PAPERBANK_GO__ = follow;
    const stop = onNoteEvent((event) => {
      if (event.kind === "navigate" && event.message && leads()) follow(event.message);
    });
    const onKey = (event: KeyboardEvent) => {
      if (PLATFORM !== "macos" && (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === "n") {
        event.preventDefault();
        newWindow();
      }
    };
    window.addEventListener("keydown", onKey);
    const place = () => {
      if (!document.hasFocus()) return;
      try {
        localStorage.setItem(PLACE, location.pathname + location.search);
      } catch {
        /* the app then starts at the Library */
      }
    };
    if (document.hasFocus()) place();
    window.addEventListener("popstate", place);
    window.addEventListener("focus", place);
    return () => {
      stop();
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("popstate", place);
      window.removeEventListener("focus", place);
      delete window.__PAPERBANK_GO__;
    };
  }, []);
  return null;
}
