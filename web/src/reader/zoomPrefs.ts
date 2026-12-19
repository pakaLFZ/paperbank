import { kept, readFlag, writeFlag } from "../settings/registry";

/*
 * Whether pages narrower than the view are centred after a zoom out (Settings, on by default). Off: a zoom out leaves
 * the page where the gesture put it, so the spot under the pointer does not jump (reader/zoom.ts). Kept in this
 * browser or app, like the theme: it is how this screen reads, not something the library holds.
 */
export function centreZoomOut(): boolean {
  return readFlag(kept.centreZoomOut, true);
}

export function setCentreZoomOut(on: boolean): void {
  writeFlag(kept.centreZoomOut, on);
}
