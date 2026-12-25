/*
 * A page that showed a failure asks again by itself. It does not wait to be told that the device is back: a reader that
 * restarts (an update) can be gone and back between two looks at the device's state, and a page may have no device picker.
 */
const FIRST_MS = 1000;
const MOST_MS = 30_000;
/* After this long without a failure the next one is retried quickly again. */
const FORGET_MS = 60_000;

let wait = FIRST_MS;
let last = -Infinity;

/** Until it is stopped: whenever the server answers, `again` is called, first after a second, then at growing intervals, since a failure that is not the connection's comes back each time. While the server does not answer it is asked every second. Returns the stop. */
export function retry(answers: () => Promise<boolean>, again: () => void): () => void {
  if (Date.now() - last > FORGET_MS) wait = FIRST_MS;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout>;
  const look = async () => {
    const up = await answers();
    if (stopped) return;
    timer = setTimeout(look, up ? (wait = Math.min(wait * 2, MOST_MS)) : FIRST_MS);
    last = Date.now();
    if (up) again();
  };
  timer = setTimeout(look, wait);
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
