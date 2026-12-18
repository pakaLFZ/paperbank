/*
 * Whether pages narrower than the view are centred after a zoom out (Settings, on by default). Off: a zoom out leaves
 * the page where the gesture put it, so the spot under the pointer does not jump (reader/zoom.ts). Kept in this
 * browser or app, like the theme: it is how this screen reads, not something the library holds.
 */
const KEY = "paperbank.centreZoomOut";

export function centreZoomOut(): boolean {
  try {
    return localStorage.getItem(KEY) !== "0";
  } catch {
    return true;
  }
}

export function setCentreZoomOut(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? "1" : "0");
  } catch {
    /* a private window keeps the default */
  }
}
