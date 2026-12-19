# Reader: the zoom benchmark, built in

## Demand

- "make the benchmark harness built in. consider make a centralized setting module so that all settings can be traced by agents" *(user, 2026-12-19)*

## Behaviour

- **The reader measures its own zoom.** On the open paper it sends, through the reader's own handlers, the events a trackpad pinch sends in WebKit (`gesturestart`, `gesturechange`, `gestureend`: three pinches out and three in, 20 steps of 1.5 % a frame, 0.35 s apart) and those of a mouse wheel with Ctrl (six notches of 30 px, 120 ms apart, in and out), and times every painted frame. About 15 seconds.
- For each stroke: the longest of its first four frames (the start), the median and longest frame while it moves and how many were over 25 ms, the largest change of size in one frame and how even the changes were, when the scale was handed to pdf.js after the last event and the longest frame from then on, the time lost over a full frame rate in the 0.7 s after it, and when a page was drawn sharp. A summary gives the worst of each and the median time to sharp.
- **Three ways to start it.**
  - (*superseded*: the reader's three-dot menu, "Measure zoom". Taken out 2026-12-20: "I see a measure zoom option in setting. wtf this is dev feature remove it from ui" (user). The benchmark is a developer's tool and has no place in the menus.) When it runs, a note asks to leave the page alone; the result shows as a table with "Copy the full result" (JSON).
  - A paper opened with `?bench=zoom` on its address is measured 2.5 s after its pages are laid out. With `?tune=...` (`app/settings-registry.md`) a number can be tried in the same run.
  - `window.paperbank.bench()` from the page; the result also stands in `window.paperbank.benchResult`.
- **From a terminal on the Mac**: `cd web && pnpm bench <server> <paper id> [--tune name:value,...] [--out result.json]` opens the address in the Mac's own WebKit (the engine of the desktop app) in a window that is never shown, waits for the result and prints it as a table (`web/bench/run.mjs`, its WebKit host `web/bench/host.swift`, compiled once into `web/bench/.build/`). `<server>` is any running paperbank serving the build to measure. On another system it prints the address to open in the browser to be measured.
- **Every result carries the settings in force** (`window.paperbank.settings()`), the browser, the view's size and pixel ratio, the paper and its page count, and the scale before and after.

## Never

- A benchmark that exists only on the machine that wrote it.
- A result without the settings it was made with.

## Status

- Met in the code (2026-12-19). `pnpm bench http://127.0.0.1:<port> <29-page paper>` on the Mac (M1, WebKit of macOS 26, 1440 x 900 at 2x) gave: start of a stroke 17 to 20 ms, frames 17 ms (median), hand-over frame 52 to 109 ms, sharp a median 112 ms after the last event (with the pinch hand-over then at once; it is now held 200 ms, see `rendering.md`).
- Synthetic pinch events reach the page the way WebKit's own do, but not through the system's gesture recogniser; for that, the measurements in `rendering.md` used real magnify events given to a hidden `WKWebView`.

## Where it lives

- `web/src/bench/zoom.ts` (the benchmark), `web/src/bench/panel.ts` (its note and table), `web/src/reader/ReaderPage.tsx` (`measure`, `?bench=zoom`, `window.paperbank.bench`), `web/bench/run.mjs`, `web/bench/host.swift`, `web/package.json` (`bench`).

## Checks

- `cd web && pnpm build`, then `pnpm bench <server> <paper id>` prints a table of eight strokes and a summary.
