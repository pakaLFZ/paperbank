/**
 * The reader's zoom benchmark, built into the app (spec/reader/benchmark.md). It zooms the paper that is open, by the same events a trackpad pinch and a Ctrl + wheel send, through the reader's own handlers, and measures every frame: how long the first frames of a stroke take, the frames while it moves, the frame in which the scale is handed to pdf.js, and how long after the last event the page is sharp again. The result carries every setting in force (settings/registry.ts), so two results can be traced to what differed.
 *
 * Run it from the reader's three-dot menu ("Measure zoom"), by opening a paper with `?bench=zoom` on its address, or with `window.paperbank.bench()`; `web/bench/run.mjs` does the second in a window that is never shown and prints the result. It stands in `window.paperbank.benchResult` when done.
 */
import type { ReadAheadViewer } from "../reader/viewer";
import { settingsNow, type SettingsNow } from "../settings/registry";

const FRAME_MS = 1000 / 60;
/* A frame longer than this is counted as slow: it is seen as a stutter at 60 frames a second. */
const SLOW_MS = 25;
const PINCH_STEPS = 20;
const PINCH_PER_STEP = 0.015;
const PINCH_PAUSE_MS = 350;
const WHEEL_NOTCHES = 6;
const WHEEL_NOTCH_PX = 30;
const WHEEL_EVERY_MS = 120;
const REST_MS = 1500;
/* How long after a stroke's last event its hand-over and sharp drawing are looked for. */
const AFTER_MS = 700;

type Frame = { at: number; gap: number; scale: number };
type Drawn = { at: number; page: number; sharp: boolean };

export type Stroke = {
  name: string;
  /** The longest of the first four frames after the stroke's first event, ms. */
  startHitchMs: number;
  /** The frames between the fourth and the last event: their median and longest, ms, and how many were slow. */
  frameMs: number;
  worstFrameMs: number;
  slowFrames: number;
  frames: number;
  /** The largest change of size shown in one frame, per cent, and how uneven the changes were (their standard deviation over their mean; 0 is a perfectly even movement). */
  biggestStepPct: number;
  unevenness: number;
  /** ms from the last event to the hand-over of the scale to pdf.js, and the longest frame from there on. */
  handOverAfterMs: number | null;
  handOverFrameMs: number | null;
  /** ms over a full frame rate lost in the 0.7 s after the last event. */
  stalledMs: number;
  /** ms from the last event until a page is drawn sharp at the new scale. */
  sharpAfterMs: number | null;
};

export type BenchResult = {
  bench: "zoom";
  when: string;
  userAgent: string;
  view: { width: number; height: number; pixelRatio: number };
  paper: string;
  pages: number;
  scale: { before: number; after: number };
  summary: { worstStartHitchMs: number; frameMs: number; worstFrameMs: number; slowFrames: number; worstHandOverFrameMs: number; sharpAfterMs: number | null };
  strokes: Stroke[];
  settings: SettingsNow;
};

const sleep = (ms: number) => new Promise<void>((done) => window.setTimeout(done, ms));
const round = (value: number) => Math.round(value * 10) / 10;

function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[sorted.length >> 1];
}

/** Run the zoom benchmark on the open paper. Nothing else may move the page meanwhile. */
export async function zoomBench(scroller: HTMLElement, viewer: ReadAheadViewer, paper: string): Promise<BenchResult> {
  const column = viewer.viewer as HTMLElement;
  const box = scroller.getBoundingClientRect();
  const x = box.left + box.width / 2;
  const y = box.top + box.height * 0.45;
  const frames: Frame[] = [];
  const drawn: Drawn[] = [];
  const handed: number[] = [];
  let recording = true;
  let last = performance.now();

  /* The scale on screen: pdf.js's, times the gesture's picture (the column's transform), read without laying anything out. */
  const shown = () => {
    const picture = /scale\(([-0-9.e]+)\)/.exec(column.style.transform);
    return viewer.currentScale * (picture ? Number(picture[1]) : 1);
  };
  const tick = () => {
    if (!recording) return;
    requestAnimationFrame(tick);
    const at = performance.now();
    frames.push({ at, gap: at - last, scale: shown() });
    last = at;
  };
  const onDrawn = ({ pageNumber, isDetailView, cssTransform }: { pageNumber: number; isDetailView?: boolean; cssTransform?: boolean }) => {
    if (!cssTransform) drawn.push({ at: performance.now(), page: pageNumber, sharp: Boolean(isDetailView) });
  };
  const onHanded = () => handed.push(performance.now());
  viewer.eventBus.on("pagerendered", onDrawn);
  viewer.eventBus.on("scalechanging", onHanded);
  requestAnimationFrame(tick);

  /* `count` events, one every `everyMs`, timed from the stroke's start so a late one does not push the rest back. */
  const send = async (count: number, everyMs: number, event: (k: number) => Event) => {
    const began = performance.now();
    const times: number[] = [];
    for (let k = 0; k < count; k++) {
      while (performance.now() < began + k * everyMs) await sleep(1);
      times.push(performance.now());
      scroller.dispatchEvent(event(k));
    }
    return times;
  };

  const measure = (name: string, times: number[]): Stroke => {
    const first = times[0];
    const lift = times[times.length - 1];
    const during = frames.filter((frame) => frame.at > first && frame.at <= lift + FRAME_MS);
    const moving = during.slice(4);
    const after = frames.filter((frame) => frame.at > lift && frame.at <= lift + AFTER_MS);
    const steps: number[] = [];
    for (let i = 1; i < during.length; i++) {
      const step = Math.abs(Math.log(during[i].scale / during[i - 1].scale));
      if (step > 1e-7) steps.push(step);
    }
    const mean = steps.reduce((sum, step) => sum + step, 0) / Math.max(steps.length, 1);
    const spread = Math.sqrt(steps.reduce((sum, step) => sum + (step - mean) ** 2, 0) / Math.max(steps.length, 1));
    const handOver = handed.find((at) => at >= lift - 5 && at <= lift + AFTER_MS) ?? null;
    const handOverFrames = handOver === null ? [] : frames.filter((frame) => frame.at >= handOver - 2 && frame.at <= handOver + 250);
    const sharp = drawn.find((draw) => draw.at >= lift && draw.at <= lift + AFTER_MS + REST_MS) ?? null;
    return {
      name,
      startHitchMs: round(Math.max(0, ...during.slice(0, 4).map((frame) => frame.gap))),
      frameMs: round(median(moving.map((frame) => frame.gap))),
      worstFrameMs: round(Math.max(0, ...moving.map((frame) => frame.gap))),
      slowFrames: moving.filter((frame) => frame.gap > SLOW_MS).length,
      frames: moving.length,
      biggestStepPct: round(100 * (Math.exp(Math.max(0, ...steps)) - 1)),
      unevenness: mean ? Math.round((100 * spread) / mean) / 100 : 0,
      handOverAfterMs: handOver === null ? null : round(handOver - lift),
      handOverFrameMs: handOverFrames.length ? round(Math.max(...handOverFrames.map((frame) => frame.gap))) : null,
      stalledMs: round(after.reduce((sum, frame) => sum + Math.max(0, frame.gap - FRAME_MS - 1), 0)),
      sharpAfterMs: sharp ? round(sharp.at - lift) : null,
    };
  };

  const before = viewer.currentScale;
  const strokes: Stroke[] = [];
  await sleep(300);

  /* A trackpad pinch as WebKit sends it: the scale since the fingers went down, in three events. */
  for (const direction of [1, -1]) {
    for (let stroke = 1; stroke <= 3; stroke++) {
      const times = await send(PINCH_STEPS + 2, FRAME_MS, (k) => {
        const name = k === 0 ? "gesturestart" : k === PINCH_STEPS + 1 ? "gestureend" : "gesturechange";
        const event = new Event(name, { bubbles: true, cancelable: true });
        return Object.assign(event, { scale: Math.exp(direction * PINCH_PER_STEP * Math.min(k, PINCH_STEPS)), clientX: x, clientY: y });
      });
      await sleep(PINCH_PAUSE_MS);
      strokes.push(measure(`pinch ${direction > 0 ? "out" : "in"}, stroke ${stroke}`, times));
    }
    await sleep(REST_MS);
  }

  /* A mouse wheel with Ctrl held, a notch at a time. */
  for (const direction of [-1, 1]) {
    const times = await send(WHEEL_NOTCHES, WHEEL_EVERY_MS, () => new WheelEvent("wheel", { deltaY: direction * WHEEL_NOTCH_PX, ctrlKey: true, clientX: x, clientY: y, bubbles: true, cancelable: true }));
    await sleep(AFTER_MS + REST_MS);
    strokes.push(measure(`wheel zoom ${direction < 0 ? "in" : "out"}, ${WHEEL_NOTCHES} notches`, times));
  }

  recording = false;
  viewer.eventBus.off("pagerendered", onDrawn);
  viewer.eventBus.off("scalechanging", onHanded);
  /* The first stroke after a rest redraws more (the pages drawn ahead), so "sharp after" is the median over the strokes, not the worst. */
  const sharp = strokes.map((stroke) => stroke.sharpAfterMs).filter((value): value is number => value !== null);
  const result: BenchResult = {
    bench: "zoom",
    when: new Date().toISOString(),
    userAgent: navigator.userAgent,
    view: { width: Math.round(box.width), height: Math.round(box.height), pixelRatio: window.devicePixelRatio },
    paper,
    pages: viewer.pagesCount,
    scale: { before: round(before * 100) / 100, after: round(viewer.currentScale * 100) / 100 },
    summary: {
      worstStartHitchMs: Math.max(...strokes.map((stroke) => stroke.startHitchMs)),
      frameMs: median(strokes.map((stroke) => stroke.frameMs)),
      worstFrameMs: Math.max(...strokes.map((stroke) => stroke.worstFrameMs)),
      slowFrames: strokes.reduce((sum, stroke) => sum + stroke.slowFrames, 0),
      worstHandOverFrameMs: Math.max(0, ...strokes.map((stroke) => stroke.handOverFrameMs ?? 0)),
      sharpAfterMs: sharp.length ? median(sharp) : null,
    },
    strokes,
    settings: settingsNow(),
  };
  return result;
}
