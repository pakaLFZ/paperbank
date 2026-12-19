// Runs the reader's built-in zoom benchmark (web/src/bench/zoom.ts) on one paper, in the Mac's own WebKit in a window that is never shown, and prints what it measured. See spec/reader/benchmark.md.
//
//   pnpm bench <server> <paper id> [--tune zoom.glideMs:60,draw.quietMs:200] [--out result.json] [--wait 90]
//
// <server> is any running paperbank that serves the build to measure, e.g. http://127.0.0.1:8890 (`pnpm build` first to measure the working tree with the local server). On another system, open the address this prints in the browser to measure, and use the panel's "Copy the full result".
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const given = process.argv.slice(2);
const places = given.filter((word, index) => !word.startsWith("--") && !(given[index - 1] ?? "").startsWith("--"));
if (places.length < 2) {
  console.error("usage: pnpm bench <server> <paper id> [--tune name:value,...] [--out result.json] [--wait seconds]");
  process.exit(64);
}
const tune = given.includes("--tune") ? given[given.indexOf("--tune") + 1] : "";
const out = given.includes("--out") ? given[given.indexOf("--out") + 1] : "";
const wait = given.includes("--wait") ? given[given.indexOf("--wait") + 1] : "90";
const address = `${places[0].replace(/\/$/, "")}/read/${places[1]}?bench=zoom${tune ? `&tune=${tune}` : ""}`;

if (process.platform !== "darwin") {
  console.log(`Open this in the browser to measure, wait for the panel, and copy the result:\n${address}`);
  process.exit(0);
}

const source = join(here, "host.swift");
const host = join(here, ".build", "host");
if (!existsSync(host) || statSync(host).mtimeMs < statSync(source).mtimeMs) {
  mkdirSync(dirname(host), { recursive: true });
  execFileSync("swiftc", ["-O", source, "-o", host], { stdio: "inherit" });
}

const result = JSON.parse(execFileSync(host, [address, wait], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }));
if (out) writeFileSync(out, JSON.stringify(result, null, 2));

console.log(`${result.userAgent}`);
console.log(`paper ${result.paper} (${result.pages} pages), view ${result.view.width} x ${result.view.height} at ${result.view.pixelRatio}x, scale ${result.scale.before} before and ${result.scale.after} after`);
const changed = Object.entries(result.settings.changed);
console.log(changed.length ? `settings changed from the built-in ones: ${changed.map(([name, value]) => `${name} = ${value}`).join(", ")}` : "settings: the built-in ones");
if (result.settings.unknown.length) console.log(`settings not known, ignored: ${result.settings.unknown.join(", ")}`);
const rows = [];
for (const stroke of result.strokes) {
  rows.push({
    stroke: stroke.name,
    "start ms": stroke.startHitchMs,
    "frame ms": stroke.frameMs,
    "worst ms": stroke.worstFrameMs,
    slow: `${stroke.slowFrames}/${stroke.frames}`,
    "biggest step %": stroke.biggestStepPct,
    uneven: stroke.unevenness,
    "hand-over after ms": stroke.handOverAfterMs,
    "hand-over frame ms": stroke.handOverFrameMs,
    "stalled ms": stroke.stalledMs,
    "sharp after ms": stroke.sharpAfterMs,
  });
}
console.table(rows);
console.log("summary", JSON.stringify(result.summary));
