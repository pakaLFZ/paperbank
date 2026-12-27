import { replyBox as box } from "./replyBox.ts";
import { test } from "node:test";
import assert from "node:assert/strict";

test("words that could not be sent go back before newer ones, an empty line between", () => {
  box.giveBack("a", "failed", "1");
  assert.equal(box.text("a"), "failed");
  box.write("b", "newer");
  box.giveBack("b", "failed", "1");
  assert.equal(box.text("b"), "failed\n\nnewer");
});

test("two that fail stand in the order they were written, whichever comes back first", () => {
  box.write("c", "newer");
  box.giveBack("c", "first", "1");
  box.giveBack("c", "second", "2");
  assert.equal(box.text("c"), "first\n\nsecond\n\nnewer");
  box.giveBack("d", "second", "2");
  box.giveBack("d", "first", "1");
  assert.equal(box.text("d"), "first\n\nsecond");
});

test("words given back and then changed are kept as changed", () => {
  box.giveBack("e", "first", "1");
  box.write("e", "changed first");
  box.giveBack("e", "second", "2");
  assert.equal(box.text("e"), "second\n\nchanged first");
});

test("a closed note keeps only a box that words came back to", () => {
  box.write("f", "typed");
  box.close("f");
  assert.equal(box.text("f"), "");
  box.giveBack("f", "failed", "1");
  box.close("f");
  assert.equal(box.text("f"), "failed");
  box.write("f", "");
  box.write("f", "typed");
  box.close("f");
  assert.equal(box.text("f"), "");
});
