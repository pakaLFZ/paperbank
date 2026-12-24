# Every setting in one place

## Demand

- "make the benchmark harness built in. consider make a centralized setting module so that all settings can be traced by agents" *(user, 2026-12-19)*

## Behaviour

- **One file holds every setting of the web app**: `web/src/settings/registry.ts`.
  - `tuning`: the numbers that decide how the reader moves and draws, in groups `zoom`, `links`, `draw`, `pan` and `pen`, each with a line saying what it does and in what unit (for example `zoom.settleMs`, `zoom.pinchRestMs`, `draw.maxCanvasPixels`, `draw.textRefreshMs`, `pan.heldDegrees`, `pen.width`). Code reads them from `tuning` at the moment of use and keeps no copy, so a changed number acts at once.
  - `kept`: every key the app keeps in the browser's or app's storage, with what it holds and whether the reader chose it in the interface (a preference) or the app remembers it by itself. Code names a key only through `kept`. This includes the theme, the device, the Library's order, both Settings switches, marks shown, two pages, the text size, the colours, where each paper was left, paper titles, the last place, the lead window, the outbox and the open topics.
- **What is in force now** is one call: `window.paperbank.settings()` in the page (the app's web inspector, or any agent driving the page) gives the tuning numbers, the built-in ones, which differ (`changed`), names it did not know (`unknown`), and the value of every kept key (for per-paper keys, how many are kept).
- **A number is tried without a build**: `localStorage["paperbank.tuning"] = '{"zoom.glideMs": 60}'` (lasts until removed) or `?tune=zoom.glideMs:60,draw.quietMs:200` on the address (that page only). A name that is not in `tuning`, or a value that is not a number, is ignored and listed under `unknown`.
- Every benchmark result carries `settings()` whole (`reader/benchmark.md`), so two results can be compared setting by setting.
- **Not in it**, each kept where it is owned: what the library holds (the citation style and the library's policy, on the server: `GET /api/settings`, `src/paperbank/policy.py`); the desktop app's `connection.json` (`src-tauri`); the sizes of single widgets, which stand with the widget.

## Never

- A tuning number written as a constant in the module that uses it.
- A storage key written as a string anywhere but `kept` (the one exception: `web/index.html` reads `paperbank.theme` before the app has loaded, and `src-tauri/src/window.rs` reads `paperbank.bank`; both are named in `kept`).

## Status

- Met in the code (2026-12-19). `tsc --noEmit` and `pnpm build` pass; `settings()` and `?tune=` were used to compare the sharp canvas's size (`draw.detailPixels`) without a build.

## Where it lives

- `web/src/settings/registry.ts`; its readers in `web/src/reader/` (`zoom.ts`, `viewer.ts`, `pan.ts`, `straightPans.ts`, `pen.ts`, `useViewer.ts`, `Cover.tsx`, `Marks.tsx`, `PageLayer.tsx`, `ReaderPage.tsx`, `zoomPrefs.ts`, `viewMemory.ts`, `paperTitles.ts`), `web/src/notes/` (`colors.ts`, `outbox.ts`), `web/src/library/SortMenu.tsx`, `web/src/topics/TopicsPage.tsx`, `web/src/ui/` (`controls.tsx`, `banks.ts`, `Navigator.tsx`, `desktop.ts`).

## Checks

- `cd web && node_modules/.bin/tsc --noEmit && pnpm build`.
- In the page: `window.paperbank.settings().changed` is `{}` with nothing tuned.
