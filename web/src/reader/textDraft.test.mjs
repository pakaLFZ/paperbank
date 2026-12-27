import { leastHeight, openText, textEdit, textUnder } from "./textDraft.ts";
import { test } from "node:test";
import assert from "node:assert/strict";

const words = (id, box, more = {}) => ({ id, page: 3, kind: "text", color: "#d00", body: "first words", anchor: { box, size: 0.02 }, ...more });
const anchorBox = (note) => note.anchor.box;

test("a click finds the box of words under it, the last drawn first, and nothing on the bare page", () => {
  const low = words("low", [0.1, 0.1, 0.5, 0.2]);
  const high = words("high", [0.3, 0.1, 0.6, 0.2]);
  const mark = { id: "mark", page: 3, kind: "highlight", anchor: { rects: [[0.1, 0.1, 0.9, 0.2]] }, body: "" };
  assert.equal(textUnder([low, high, mark], [0.4, 0.15], anchorBox), high);
  assert.equal(textUnder([low, high, mark], [0.2, 0.15], anchorBox), low);
  assert.equal(textUnder([low, high, mark], [0.8, 0.15], anchorBox), null);
});

test("words that need more lines than their box are found where they show", () => {
  const long = words("long", [0.1, 0.1, 0.3, 0.12]);
  assert.equal(textUnder([long], [0.2, 0.18], anchorBox), null);
  assert.equal(textUnder([long], [0.2, 0.18], () => [0.1, 0.1, 0.3, 0.2]), long);
});

test("an opened box starts with its own words, place and size", () => {
  const note = words("a", [0.1, 0.4, 0.5, 0.5]);
  assert.deepEqual(openText(note, 0.014), { page: 3, point: [0.1, 0.4], text: "first words", size: 0.02, note });
});

test("nothing changed writes nothing, even where the words stand taller than the box", () => {
  const note = words("a", [0.1, 0.4, 0.5, 0.42]);
  assert.deepEqual(textEdit(note, "first words", 0.02, 0.09), { kind: "none" });
  assert.deepEqual(textEdit(note, " first words\n", 0.02, 0.09), { kind: "none" });
});

test("new words change the same box: its place and width stay, and it grows only when it must", () => {
  const note = words("a", [0.1, 0.4, 0.5, 0.5]);
  assert.deepEqual(textEdit(note, "second words", 0.02, 0.05), { kind: "change", changes: { body: "second words" } });
  assert.deepEqual(textEdit(note, "many words", 0.02, 0.15), { kind: "change", changes: { body: "many words", anchor: { size: 0.02, box: [0.1, 0.4, 0.5, 0.55] } } });
});

test("a new size alone changes the box and not its words", () => {
  const note = words("a", [0.1, 0.4, 0.5, 0.5]);
  assert.equal(leastHeight(note, 0.04), 0.09999999999999998 * 2);
  assert.deepEqual(textEdit(note, "first words", 0.04, 0.05), { kind: "change", changes: { anchor: { size: 0.04, box: [0.1, 0.4, 0.5, 0.6] } } });
});

test("a box emptied goes, and one at the page's foot stays on the page", () => {
  assert.deepEqual(textEdit(words("a", [0.1, 0.4, 0.5, 0.5]), "  \n", 0.02, 0.05), { kind: "remove" });
  assert.deepEqual(textEdit(words("a", [0.1, 0.9, 0.5, 0.95]), "more", 0.02, 0.3).changes.anchor.box, [0.1, 0.9, 0.5, 1]);
});
