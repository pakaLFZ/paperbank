/**
 * Every setting of the web app, in this one file (spec/app/settings-registry.md), so a person or an agent can trace any of them from here:
 *
 * - `tuning`: the numbers that decide how the reader moves and draws. Code reads them from here at the moment of use and keeps no copy, so a changed number acts at once.
 * - `kept`: everything the app keeps on the device (localStorage), each key with what it holds and whether the reader chose it in the interface.
 *
 * What is in force now: `window.paperbank.settings()` in the page's console, and every benchmark result carries it (bench/). A number is tried without a build by `localStorage["paperbank.tuning"] = '{"zoom.glideMs": 60}'` or by `?tune=zoom.glideMs:60,draw.quietMs:200` on the address; both hold until removed, and `settings().changed` lists them.
 *
 * Not here: what the library itself holds (the citation style and the library's policy are on the server, `GET /api/settings`, src/paperbank/policy.py), the desktop app's `connection.json` (src-tauri), and the sizes of single widgets, which stand with the widget.
 */
export const tuning = {
  zoom: {
    /** ms without a wheel or key zoom step before the scale is handed to pdf.js. */
    settleMs: 180,
    /** ms after that hand-over before pdf.js draws the pages sharp, so a zoom made in several steps is not held up by drawing between them. */
    drawAfterMs: 100,
    /** ms after two pinching fingers lift before the scale is handed to pdf.js and drawn. The hand-over stops the page for a frame or several (pdf.js lays every page out at the new scale); a pinch taken up again within this time goes on as one movement of the same picture, so pinches made one after another never meet that stop. 0 hands over as the fingers lift. */
    pinchRestMs: 200,
    /** Time constant, in ms, of the glide of a wheel or key zoom step: each frame covers the part of the way left that this gives. */
    glideMs: 40,
    /** The same for a pinch. 0 shows each pinch event as it is, in the next frame, with no delay; a value near a frame (16) evens out pinch events that fall unevenly on the frames, at the price of the picture running that far behind the fingers. */
    pinchGlideMs: 0,
    /** The least a gliding picture moves in a frame, as a part of its size, so a glide ends in a short even run. */
    creep: 0.0008,
    /** The smallest and largest scale (1 is 100 %). */
    minScale: 0.1,
    maxScale: 10,
    /** Wheel pixels (with Ctrl or Cmd) that zoom by a factor of e. */
    wheelPixelsPerE: 300,
    /** "Fit the width" never goes past this scale: a wide screen keeps a readable line. */
    maxFit: 1.6,
  },
  /** The Links map of the Topics page (topics/links). */
  links: {
    /** How far one notch of a mouse wheel zooms, as a power of e: 0.12 is about 13 %. */
    notchStep: 0.12,
    /** Time constant, in ms, of the glide of a wheel or key zoom step. */
    glideMs: 90,
    /** The same for a trackpad pinch: just enough to even out its events. */
    pinchGlideMs: 25,
    /** New papers on the map fade in one after another: ms from one to the next, the most ms for all of them, and ms each takes. */
    appearEachMs: 14,
    appearAllMs: 900,
    appearMs: 260,
    /** Pinch pixels (Ctrl + wheel, as Chromium sends a pinch) that zoom by a factor of e. */
    pinchPixelsPerE: 110,
  },
  draw: {
    /** The most pixels of the canvas of a whole page; past it pdf.js adds a sharp canvas of the visible part. */
    maxCanvasPixels: 2 ** 24,
    /** The most pixels of that sharp canvas. */
    detailPixels: 2 ** 25,
    /** Pages drawn ahead in the scroll direction once the view is quiet. */
    pagesAhead: 3,
    /** ms without a scroll or zoom before the view counts as quiet. */
    quietMs: 150,
    /** A page ahead is drawn only if it begins within this many view heights. */
    aheadViews: 6,
    /** ms without a scroll event before the view counts as standing still. */
    stillMs: 100,
    /** View heights a second past which nothing is drawn. */
    fastViewsPerSecond: 4,
    /** View heights a second up to which a two-finger pan of a zoomed page is drawn sharp as it goes. */
    slowViewsPerSecond: 0.5,
    /** ms a sharp drawing may take for it to be made during such a pan. */
    sharpBudgetMs: 40,
    /** Papers kept loaded after they were read or pointed at. */
    papersKept: 3,
    /** A page's words (text layer) keep the layout they were made with and follow the page by a transform. Once the view has been quiet this long, in ms, the words of a page within `textNearViews` view heights of the view that stand further than `textRefreshRatio` from the scale they were laid out at are laid out afresh, one page a frame. */
    textRefreshMs: 400,
    textRefreshRatio: 1.25,
    textNearViews: 0.5,
  },
  pan: {
    /** Degrees off an axis up to which a pan is kept on the axis ("Keep pans straight"). */
    heldDegrees: 14,
    /** Degrees off an axis from which a pan moves exactly as the hand does. */
    freeDegrees: 38,
    /** Time constant, in ms, of the memory of a pan's direction. */
    memoryMs: 90,
    /** A pause this long, in ms, begins the direction afresh. */
    newStrokeMs: 150,
    /** Pixels a right-button press must move to be a drag, not a click. */
    movePx: 4,
  },
  pen: {
    /** Width of the pen's line, as a part of the page's width. */
    width: 0.003,
    opacity: 0.92,
    /** The least distance between two kept points of a stroke, as a part of the page's width. */
    step: 0.0008,
    /** The largest share of a fast stroke's wander off a line across or down the page that is held back (penSteady.ts); 0 turns the pull off. */
    steadyMost: 0.65,
    /** Pointer speed in CSS px per ms below which a stroke is drawn exactly as moved. */
    steadySlow: 0.3,
    /** Pointer speed in CSS px per ms from which the pull is at its full share. */
    steadyFast: 1,
    /** Lean off the axis, in degrees, up to which the pull is at its full share. */
    steadyHeldDegrees: 7,
    /** Lean off the axis, in degrees, from which there is no pull. */
    steadyFreeDegrees: 20,
    /** Time constant in ms of the stroke's remembered direction and speed. */
    steadyMemoryMs: 50,
    /** Time constant in ms of the line a fast stroke is held to: where it has run lately. */
    steadyLineMs: 120,
  },
};

export type Tuning = typeof tuning;

type Kept = { key: string; holds: string; chosen: boolean; prefix?: boolean; session?: boolean };

/** Every key the app keeps in the browser's or app's storage (localStorage, or sessionStorage where `session`). `chosen`: the reader set it in the interface (a preference); otherwise the app remembers it by itself. */
export const kept = {
  theme: { key: "paperbank.theme", holds: '"light" or "dark"; absent, the system\'s setting is followed (also read by index.html before the app starts)', chosen: true },
  bank: { key: "paperbank.bank", holds: "which device's library this window reads, by the device's id in connection.json (\"cloud\" and \"local\" for the first two) (desktop app; read at start by src-tauri/src/window.rs and ui/bootBanks.ts)", chosen: true },
  librarySort: { key: "paperbank.librarySort", holds: 'the Library\'s order, {"by": "read" | "added" | "name", "reverse": boolean}', chosen: true },
  straightPans: { key: "paperbank.straightPans", holds: 'Settings, "Keep pans straight": "1" or "0"; absent, on', chosen: true },
  centreZoomOut: { key: "paperbank.centreZoomOut", holds: 'Settings, "Centre pages when zoomed out": "1" or "0"; absent, on', chosen: true },
  marksShown: { key: "paperbank.marksShown", holds: 'the reader shows marks and comments: "1" or "0"; absent, on', chosen: true },
  twoPages: { key: "paperbank.twoPages", holds: 'the reader shows two pages side by side: "1" or "0"; absent, off', chosen: true },
  textSize: { key: "paperbank.textSize", holds: "the size a new box of words starts at, as a part of the page's width", chosen: true },
  appTextSize: { key: "paperbank.appTextSize", holds: 'Settings, "Text size": the whole app\'s size in the desktop app, "0.9", "1", "1.1", "1.25" or "1.5"; absent, 1', chosen: true },
  settingsOpen: { key: "paperbank.settingsOpen", holds: "which folded sections of Settings are open, as a JSON list of their names", chosen: true },
  color: { key: "paperbank.color", holds: "the marker colour in use, as a JSON string", chosen: true },
  recentColors: { key: "paperbank.recentColors", holds: "the colours last used, newest first, as a JSON list", chosen: true },
  tuning: { key: "paperbank.tuning", holds: 'numbers of `tuning` to use instead of the built-in ones, {"zoom.glideMs": 60}', chosen: false },
  view: { key: "paperbank.view.", holds: "per paper (the key ends in its id): where it was left, the zoom or fit, page and position", chosen: false, prefix: true },
  titles: { key: "paperbank.titles", holds: "short names and titles of papers already seen, so a paper's top row shows at once", chosen: false },
  lastPlace: { key: "paperbank.lastPlace", holds: "the address the app was last on, to start there again", chosen: false },
  leadWindow: { key: "paperbank.leadWindow", holds: "the label of the desktop window that answers \"open this paper\" from outside", chosen: false },
  linksOptions: { key: "paperbank.linksOptions", holds: "how the Links map is drawn and how its springs pull, as JSON (topics/links/options.ts); only what differs from the built-in choice", chosen: true },
  linksPane: { key: "paperbank.linksPane", holds: 'the Links map shows its options: "1" or "0"; absent, where the window is wide', chosen: true },
  topicsOpen: { key: "paperbank.topics.open", holds: "the topics unfolded on the Topics page, for this visit only (sessionStorage)", chosen: false, session: true },
  outbox: { key: "paperbank.outbox", holds: "notes not yet saved to the server, sent again when it answers", chosen: false },
} satisfies Record<string, Kept>;

/** A kept "1"/"0" choice, or `fallback` when nothing is kept or nothing can be. */
export function readFlag(entry: Kept, fallback: boolean): boolean {
  try {
    const value = localStorage.getItem(entry.key);
    return value === null ? fallback : value === "1";
  } catch {
    return fallback;
  }
}

export function writeFlag(entry: Kept, on: boolean): void {
  try {
    localStorage.setItem(entry.key, on ? "1" : "0");
  } catch {
    /* a private window keeps the choice for this visit only */
  }
}

const builtIn = JSON.parse(JSON.stringify(tuning)) as Tuning;
const changed: Record<string, number> = {};
const unknown: string[] = [];

function tune(name: string, value: unknown): void {
  const [group, field] = name.split(".");
  const fields = (tuning as Record<string, Record<string, number>>)[group];
  if (!fields || !(field in fields) || typeof value !== "number" || !Number.isFinite(value)) {
    unknown.push(name);
    return;
  }
  fields[field] = value;
  changed[name] = value;
}

function tuneFromDevice(): void {
  try {
    const stored = JSON.parse(localStorage.getItem(kept.tuning.key) ?? "{}") as Record<string, unknown>;
    for (const name of Object.keys(stored)) tune(name, stored[name]);
  } catch {
    /* nothing kept, or not JSON: the built-in numbers hold */
  }
  const asked = new URLSearchParams(window.location.search).get("tune");
  if (!asked) return;
  for (const pair of asked.split(",")) {
    const [name, value] = pair.split(":");
    tune(name, Number(value));
  }
}
tuneFromDevice();

export type SettingsNow = { tuning: Tuning; builtIn: Tuning; changed: Record<string, number>; unknown: string[]; kept: Record<string, { key: string; holds: string; chosen: boolean; value: string | null }> };

/** Everything in force now: the tuning numbers, which of them differ from the built-in ones, and what the device keeps. */
export function settingsNow(): SettingsNow {
  const stored: SettingsNow["kept"] = {};
  for (const [name, entry] of Object.entries(kept) as [string, Kept][]) {
    let value: string | null = null;
    try {
      if (entry.prefix) value = `${Object.keys(localStorage).filter((key) => key.startsWith(entry.key)).length} kept`;
      else value = (entry.session ? sessionStorage : localStorage).getItem(entry.key);
    } catch {
      /* nothing can be read */
    }
    stored[name] = { key: entry.key, holds: entry.holds, chosen: entry.chosen, value };
  }
  return { tuning: JSON.parse(JSON.stringify(tuning)) as Tuning, builtIn, changed: { ...changed }, unknown: [...unknown], kept: stored };
}

declare global {
  interface Window {
    paperbank?: { settings: typeof settingsNow; bench?: () => Promise<unknown>; benchResult?: unknown };
  }
}
window.paperbank = { ...window.paperbank, settings: settingsNow };
