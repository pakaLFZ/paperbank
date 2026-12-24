import * as e from "./folderEdits.ts";
import { test } from "node:test";
import assert from "node:assert/strict";

const auto = { key: "gas", label: "CO2/N2", papers: [], folders: [
  { key: "gas/a", label: "Uptake", papers: ["p1"], folders: [] },
  { key: "gas/b", label: "Barriers", papers: ["p2", "p3"], folders: [] },
] };
const own = { key: "filed-1", label: "Mine", path: "Mine", papers: ["p4"], folders: [{ key: "filed-2", label: "Deep", path: "Mine/Deep", papers: [], folders: [] }] };
const shelf = [own, auto];

test("renaming an automatic folder writes its whole top folder down, renamed", () => {
  const { edit, carry } = e.adopt(shelf, "gas/b", "Rotation");
  assert.deepEqual(edit.file, { p1: "CO2-N2/Uptake", p2: "CO2-N2/Rotation", p3: "CO2-N2/Rotation" });
  assert.equal(carry.get("gas/b"), "CO2-N2/Rotation");
  assert.equal(e.adopt(shelf, "gas", "Gas").edit.file.p1, "Gas/Uptake");
});

test("a folder's own path, and the path an automatic one would get", () => {
  assert.equal(e.pathOf(shelf, "filed-2"), "Mine/Deep");
  assert.equal(e.pathOf(shelf, "gas/a"), "CO2-N2/Uptake");
});

test("putting something in an own folder claims nothing", () => {
  assert.deepEqual(e.claimed(shelf, "filed-2").edit, {});
  assert.equal(Object.keys(e.claimed(shelf, "gas/a").edit.file).length, 3);
});

test("a new folder's name is free, and folders are found by path in any case", () => {
  assert.equal(e.freeName([{ label: "new folder" }, { label: "New folder 2" }]), "New folder 3");
  assert.equal(e.byPath(shelf, "mine/deep").key, "filed-2");
});
