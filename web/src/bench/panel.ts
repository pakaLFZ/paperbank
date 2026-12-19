import type { BenchResult } from "./zoom";

/* The benchmark's own panel, drawn outside React so it changes nothing of the reader it measures. */
const PANEL = "glass fixed bottom-6 left-1/2 z-[60] flex max-h-[70vh] -translate-x-1/2 flex-col gap-3 overflow-auto rounded-[var(--radius-card)] p-4 text-[13px] text-[var(--color-ink)]";
const BUTTON = "h-8 rounded-[var(--radius-control)] px-3 text-[13px] hover:bg-[var(--color-hover)]";

/** A note that the measurement runs; returns the function that takes it away. */
export function showMeasuring(): () => void {
  const note = document.createElement("div");
  note.className = PANEL;
  note.setAttribute("role", "status");
  note.textContent = "Measuring zoom: about 15 seconds, please leave the page alone.";
  document.body.append(note);
  return () => note.remove();
}

/** The result as a table, with a button that copies all of it as JSON. */
export function showResult(result: BenchResult): void {
  const panel = document.createElement("div");
  panel.className = PANEL;
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "Zoom benchmark");
  const heading = document.createElement("div");
  heading.className = "font-medium";
  const { summary } = result;
  heading.textContent = `Zoom benchmark: start of a stroke ${summary.worstStartHitchMs} ms at worst, a frame ${summary.frameMs} ms (worst ${summary.worstFrameMs}), hand-over frame ${summary.worstHandOverFrameMs} ms at worst, sharp ${summary.sharpAfterMs ?? "?"} ms after the last event`;
  const table = document.createElement("table");
  table.className = "border-separate border-spacing-x-3 text-left tabular-nums";
  const head = table.insertRow();
  for (const name of ["Stroke", "Start, ms", "Frame, ms", "Worst, ms", "Slow frames", "Hand-over frame, ms", "Sharp after, ms"]) {
    const cell = document.createElement("th");
    cell.className = "font-normal text-[var(--color-ink-muted)]";
    cell.textContent = name;
    head.append(cell);
  }
  for (const stroke of result.strokes) {
    const row = table.insertRow();
    for (const value of [stroke.name, stroke.startHitchMs, stroke.frameMs, stroke.worstFrameMs, `${stroke.slowFrames} of ${stroke.frames}`, stroke.handOverFrameMs ?? "", stroke.sharpAfterMs ?? ""]) row.insertCell().textContent = String(value);
  }
  const buttons = document.createElement("div");
  buttons.className = "flex justify-end gap-2";
  const copy = document.createElement("button");
  copy.type = "button";
  copy.className = BUTTON;
  copy.textContent = "Copy the full result";
  copy.addEventListener("click", () => {
    void navigator.clipboard.writeText(JSON.stringify(result, null, 2)).then(() => {
      copy.textContent = "Copied";
    });
  });
  const close = document.createElement("button");
  close.type = "button";
  close.className = BUTTON;
  close.textContent = "Close";
  close.addEventListener("click", () => panel.remove());
  buttons.append(copy, close);
  panel.append(heading, table, buttons);
  document.body.append(panel);
}
