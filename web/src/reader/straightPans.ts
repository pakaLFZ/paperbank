import { kept, readFlag, tuning, writeFlag } from "../settings/registry";

/*
 * "Keep pans straight" (Settings, on by default): a pan that runs nearly straight up, down or across keeps the page on that line, and the more it leans the more of the lean is let through, with no lock and no angle at which it snaps (spec/reader/rendering.md). Kept in this browser or app, like the theme: it is how this screen reads, not something the library holds.
 */
export function straightPans(): boolean {
  return readFlag(kept.straightPans, true);
}

export function setStraightPans(on: boolean): void {
  writeFlag(kept.straightPans, on);
}

const degrees = (angle: number) => Math.tan((angle * Math.PI) / 180);

/* How far a pan leans off the nearer axis, as sideways over forward: up to `heldDegrees` none of the lean moves the page, from `freeDegrees` on all of it does. The direction is that of the last movements, each earlier one counting for less by the time constant `memoryMs`; a pause of `newStrokeMs` begins it afresh (settings/registry.ts, tuning.pan). */
/** One pan's steps made straighter: give each step (dx, dy) and its time, get the step to move the page by. */
export function straightener(): (dx: number, dy: number, at: number) => [number, number] {
  let x = 0;
  let y = 0;
  let last = -Infinity;
  return (dx, dy, at) => {
    const held = degrees(tuning.pan.heldDegrees);
    const free = degrees(tuning.pan.freeDegrees);
    const remembered = at - last > tuning.pan.newStrokeMs ? 0 : Math.exp(-(at - last) / tuning.pan.memoryMs);
    x = x * remembered + dx;
    y = y * remembered + dy;
    last = at;
    const across = Math.abs(x);
    const down = Math.abs(y);
    const lean = Math.min(across, down) / Math.max(across, down, 1e-9);
    const part = Math.min(1, Math.max(0, (lean - held) / (free - held)));
    const share = part * part * (3 - 2 * part);
    return down >= across ? [dx * share, dy] : [dx, dy * share];
  };
}
