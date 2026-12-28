/** How to reach one device: whether its server answers, how the shell says it stands, and the shell's one connection to it. */
export type Way = { answers: () => Promise<boolean>; state: () => Promise<string | undefined>; connect: () => Promise<void> };

const LOOK_MS = 700;

/** Whether a device answers, connecting it first, once, when it is not connected; `connecting` is told so. For something the user asked of a device no window shows. */
export async function reach(way: Way, connecting: () => void): Promise<boolean> {
  if (await way.answers()) return true;
  let state = await way.state();
  if (state === "idle" || state === "failed") {
    connecting();
    await way.connect();
    state = await way.state();
  }
  while (state === "connecting" || state === "updating" || state === "installing") {
    await new Promise((done) => setTimeout(done, LOOK_MS));
    state = await way.state();
  }
  return state === "ready" && way.answers();
}
