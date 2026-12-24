import { registerHooks } from "node:module";
import { test } from "node:test";
import assert from "node:assert/strict";

/* The app's modules import each other without an ending, and the registry reads the page's address. */
registerHooks({ resolve: (name, context, next) => next(name.startsWith(".") && !/\.\w+$/.test(name) ? `${name}.ts` : name, context) });
globalThis.window = { location: { search: "" } };
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const { wheelReader, zoomFactor } = await import("./wheel.ts");

const wheel = (more) => ({ deltaX: 0, deltaY: 0, deltaMode: 0, ctrlKey: false, metaKey: false, timeStamp: 0, ...more });

test("a mouse wheel zooms, two fingers slide, and a pinch comes as Ctrl", () => {
  assert.equal(wheelReader()(wheel({ deltaY: 100, wheelDeltaY: -120 })), "notch");
  assert.equal(wheelReader()(wheel({ deltaY: 3, deltaMode: 1 })), "notch");
  assert.equal(wheelReader()(wheel({ deltaY: 4, wheelDeltaY: -12 })), "slide");
  assert.equal(wheelReader()(wheel({ deltaY: 40, deltaX: 3, wheelDeltaY: -120 })), "slide");
  assert.equal(wheelReader()(wheel({ deltaY: -2.5, ctrlKey: true, wheelDeltaY: 7 })), "pinch");
  assert.equal(wheelReader()(wheel({ deltaY: 100, ctrlKey: true, wheelDeltaY: -120 })), "notch");
});

test("a fast slide stays a slide, and a new movement is judged afresh", () => {
  const read = wheelReader();
  assert.equal(read(wheel({ deltaY: 5, wheelDeltaY: -15, timeStamp: 10 })), "slide");
  assert.equal(read(wheel({ deltaY: 40, wheelDeltaY: -120, timeStamp: 26 })), "slide");
  assert.equal(read(wheel({ deltaY: 100, wheelDeltaY: -120, timeStamp: 900 })), "notch");
});

test("a wheel spun fast never leaps, and out undoes in", () => {
  const one = zoomFactor("notch", wheel({ deltaY: -100, wheelDeltaY: 120 }));
  assert.ok(one > 1.05 && one < 1.2);
  assert.equal(zoomFactor("notch", wheel({ deltaY: -900, wheelDeltaY: 1080 })), one * one);
  assert.ok(Math.abs(one * zoomFactor("notch", wheel({ deltaY: 100, wheelDeltaY: -120 })) - 1) < 1e-9);
});
