import { DESKTOP } from "../api";
import { kept } from "../settings/registry";

/*
 * The app's text size (Settings, General): in the desktop app the whole window is drawn larger or smaller, words,
 * buttons and pages alike, as a browser's zoom does (the webview's zoom), so nothing is laid out differently. A browser
 * has its own zoom (Ctrl + and Ctrl -), so there the setting is not offered.
 */

export const TEXT_SIZES = [0.9, 1, 1.1, 1.25, 1.5];

export function appTextSize(): number {
  const kept_ = Number(localStorage.getItem(kept.appTextSize.key));
  return TEXT_SIZES.includes(kept_) ? kept_ : 1;
}

function apply(size: number): void {
  if (!DESKTOP) return;
  void import("@tauri-apps/api/webview").then(({ getCurrentWebview }) => getCurrentWebview().setZoom(size)).catch(() => undefined);
}

export function setAppTextSize(size: number): void {
  if (size === 1) localStorage.removeItem(kept.appTextSize.key);
  else localStorage.setItem(kept.appTextSize.key, String(size));
  apply(size);
}

/** Draw this window at the kept size, and follow a change made in another window. */
export function followAppTextSize(): void {
  apply(appTextSize());
  window.addEventListener("storage", (event) => {
    if (event.key === kept.appTextSize.key) apply(appTextSize());
  });
}
