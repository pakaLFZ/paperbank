/*
 * "Keep pans straight" (Settings, on by default): a pan that runs nearly straight up, down or across keeps the page on that line, and the more it leans the more of the lean is let through, with no lock and no angle at which it snaps (spec/reader/rendering.md). Kept in this browser or app, like the theme: it is how this screen reads, not something the library holds.
 */
const KEY = "paperbank.straightPans";

export function straightPans(): boolean {
  try {
    return localStorage.getItem(KEY) !== "0";
  } catch {
    return true;
  }
}

export function setStraightPans(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? "1" : "0");
  } catch {
    /* a private window keeps the default */
  }
}

const degrees = (angle: number) => Math.tan((angle * Math.PI) / 180);
/* How far a pan leans off the nearer axis, as sideways over forward: up to HELD none of the lean moves the page, from FREE on all of it does. */
const HELD = degrees(14);
const FREE = degrees(38);
/* The direction is that of the last movements, each earlier one counting for less by this time constant; a pause this long begins it afresh. */
const MEMORY_MS = 90;
const NEW_STROKE_MS = 150;

/** One pan's steps made straighter: give each step (dx, dy) and its time, get the step to move the page by. */
export function straightener(): (dx: number, dy: number, at: number) => [number, number] {
  let x = 0;
  let y = 0;
  let last = -Infinity;
  return (dx, dy, at) => {
    const kept = at - last > NEW_STROKE_MS ? 0 : Math.exp(-(at - last) / MEMORY_MS);
    x = x * kept + dx;
    y = y * kept + dy;
    last = at;
    const across = Math.abs(x);
    const down = Math.abs(y);
    const lean = Math.min(across, down) / Math.max(across, down, 1e-9);
    const part = Math.min(1, Math.max(0, (lean - HELD) / (FREE - HELD)));
    const share = part * part * (3 - 2 * part);
    return down >= across ? [dx * share, dy] : [dx, dy * share];
  };
}
