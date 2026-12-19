/*
 * The pen's pull towards a straight line across or down the page (spec/reader/marks-and-comments.md). A fast stroke that runs
 * nearly across or nearly down is drawn nearer the straight line it runs along: part of its wander off that line is
 * held back. It is friction, not a snap: a slow stroke is drawn exactly as the hand moved, and the pull fades in
 * with speed and fades out as the stroke leans further off the axis, so a curve or a slanted stroke is never forced
 * straight. The line held to is where the stroke has run lately (its height across, or its place down, averaged over
 * `steadyLineMs`), so a line drawn on a slight slope still follows it, and the drawn line comes back to the pointer
 * as the stroke slows or turns, leaving no lasting gap between them.
 */

export type SteadySettings = { steadyMost: number; steadySlow: number; steadyFast: number; steadyHeldDegrees: number; steadyFreeDegrees: number; steadyMemoryMs: number; steadyLineMs: number };

const tan = (angle: number) => Math.tan((angle * Math.PI) / 180);
const smooth = (part: number) => {
  const t = Math.min(1, Math.max(0, part));
  return t * t * (3 - 2 * t);
};

/**
 * One stroke's points made steadier. Give each pointer sample in CSS pixels from the page's corner (x, y) and its
 * time in ms; get the point to draw, in the same units. `settings` is read at each sample (pen.ts gives
 * tuning.pen): `steadyMost` the largest share of the wander held back (0 turns it off), `steadySlow`/`steadyFast` the speeds in px/ms between which the pull fades
 * in, `steadyHeldDegrees`/`steadyFreeDegrees` the lean up to which it pulls fully and from which not at all,
 * `steadyMemoryMs` how long a movement counts towards the stroke's direction and speed, `steadyLineMs` how long
 * its position counts towards the line held to.
 */
export function steadier(settings: () => SteadySettings): (x: number, y: number, at: number) => [number, number] {
  let last: [number, number, number] | null = null;
  let across = 0;
  let down = 0;
  let speed = 0;
  let line: [number, number] = [0, 0];
  let wasAcross = true;
  return (x, y, at) => {
    const pen = settings();
    if (!last) {
      last = [x, y, at];
      line = [x, y];
      return [x, y];
    }
    const dt = Math.max(at - last[2], 1);
    const kept = Math.exp(-dt / pen.steadyMemoryMs);
    const dx = x - last[0];
    const dy = y - last[1];
    across = across * kept + dx;
    down = down * kept + dy;
    speed = speed * kept + (Math.hypot(dx, dy) / dt) * (1 - kept);
    last = [x, y, at];
    const lean = Math.min(Math.abs(across), Math.abs(down)) / Math.max(Math.abs(across), Math.abs(down), 1e-9);
    const held = tan(pen.steadyHeldDegrees);
    const offAxis = smooth((lean - held) / (tan(pen.steadyFreeDegrees) - held));
    const fast = smooth((speed - pen.steadySlow) / (pen.steadyFast - pen.steadySlow));
    const share = 1 - pen.steadyMost * fast * (1 - offAxis);
    const isAcross = Math.abs(across) >= Math.abs(down);
    const follow = 1 - Math.exp(-dt / pen.steadyLineMs);
    line = share > 0.999 || isAcross !== wasAcross ? [x, y] : [line[0] + (x - line[0]) * follow, line[1] + (y - line[1]) * follow];
    wasAcross = isAcross;
    return isAcross ? [x, line[1] + (y - line[1]) * share] : [line[0] + (x - line[0]) * share, y];
  };
}
