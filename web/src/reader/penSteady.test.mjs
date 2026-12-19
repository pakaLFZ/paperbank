import { test } from "node:test";
import assert from "node:assert/strict";
import { steadier } from "./penSteady.ts";

const SETTINGS = { steadyMost: 0.65, steadySlow: 0.3, steadyFast: 1, steadyHeldDegrees: 7, steadyFreeDegrees: 20, steadyMemoryMs: 50, steadyLineMs: 120 };

/* A stroke from (0, 100) to the right, its height wandering by a sine of amplitude `wander` px, at `speed` px/ms; the most it is drawn off the straight line once under way (after 800 px). */
function stroke(speed, wander, slope = 0, settings = SETTINGS) {
  const steady = steadier(() => settings);
  let most = 0;
  for (let k = 0; k <= 800; k++) {
    const x = k * 2;
    const y = 100 + x * slope + wander * Math.sin(k / 9);
    const [, drawnY] = steady(x, y, (k * 2) / speed);
    if (k >= 400) most = Math.max(most, Math.abs(drawnY - 100 - x * slope));
  }
  return { most };
}

test("a slow stroke is drawn as the hand moved", () => {
  assert.ok(stroke(0.1, 6).most > 5.9);
});

test("a fast stroke near the axis wanders less, but is not snapped", () => {
  const { most } = stroke(2, 6);
  assert.ok(most < 6 * (1 - SETTINGS.steadyMost) + 0.6, String(most));
  assert.ok(most > 1, String(most));
});

test("a fast slanted stroke is left alone", () => {
  const { most } = stroke(2, 0, Math.tan((30 * Math.PI) / 180));
  assert.ok(most < 0.01, String(most));
});

test("steadyMost 0 turns the pull off", () => {
  assert.ok(stroke(2, 6, 0, { ...SETTINGS, steadyMost: 0 }).most > 5.9);
});
