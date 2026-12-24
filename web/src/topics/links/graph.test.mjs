import { registerHooks } from "node:module";
import { test } from "node:test";
import assert from "node:assert/strict";

/* The app's modules import each other without an ending, and the registry reads the page's address. */
registerHooks({ resolve: (name, context, next) => next(name.startsWith(".") && !/\.\w+$/.test(name) ? `${name}.ts` : name, context) });
globalThis.window = { location: { search: "" } };
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const { build, grouping, matching, tones, yearPlace, yearPlaces } = await import("./graph.ts");
const { DEFAULTS, differing, read } = await import("./options.ts");
const { springs } = await import("./physics.ts");

const paper = (id, year, title = id) => [id, { id, year, title, label: `${id} ${year}`, authors: "A. Person", kind: "paper" }];
const papers = new Map([paper("a1", 2020), paper("b2", 2010), paper("c3", 2015), paper("d4", 2001), paper("e5", null, "Lonely work")]);
const link = (from, to) => ({ from, to, by: "list", page: null, label: "" });
const map = { links: [link("a1", "b2"), link("c3", "b2"), link("c3", "d4"), link("a1", "gone")], hidden: [], clusters: [{ key: "k", label: "K", papers: ["a1", "b2", "c3"] }], places: { d4: [50, -20] } };
const graph = (more = {}) => build({ map, papers, groups: grouping("clusters", map, []), unlinked: false, sized: true, selected: null, around: null, stood: new Map(), ...more });

test("linked papers are drawn; orphans when asked, the selected one always", () => {
  const ids = (found) => found.dots.map((dot) => dot.id);
  assert.deepEqual(ids(graph()), ["a1", "b2", "c3", "d4"]);
  assert.equal(graph().lines.length, 3);
  assert.deepEqual(ids(graph({ unlinked: true })).at(-1), "e5");
  assert.deepEqual(ids(graph({ selected: "e5" })).at(-1), "e5");
});

test("a paper cited more is larger, and one paper's links stand alone around it", () => {
  const { byId } = graph();
  assert.ok(byId.get("b2").radius > byId.get("d4").radius && byId.get("d4").radius > byId.get("a1").radius);
  assert.equal(new Set(graph({ sized: false }).dots.map((dot) => dot.radius)).size, 1);
  const alone = graph({ around: "a1" });
  assert.deepEqual(alone.dots.map((dot) => dot.id), ["a1", "b2"]);
  assert.deepEqual(alone.byId.get("a1").place, { x: 0, y: 0 });
});

test("a group keeps its colour when another grows past it", () => {
  const [a, b] = [{ papers: ["3", "1"] }, { papers: ["2", "4"] }];
  assert.deepEqual(tones([a, b]), [1, 2]);
  assert.deepEqual(tones([{ papers: [...b.papers, "5"] }, a]), [2, 1]);
  assert.deepEqual(tones(Array.from({ length: 10 }, (_, n) => ({ papers: [String(n)] }))).slice(7), [8, 0, 0]);
});

test("the same map settles the same way, and a placed paper stays where it was put", () => {
  const settle = () => {
    const made = graph();
    springs(made, DEFAULTS).simulation.tick(200);
    return made.dots.map((dot) => [dot.x, dot.y]);
  };
  assert.deepEqual(settle(), settle());
  assert.deepEqual(settle()[3], [50, -20]);
});

test("ordered by year every paper stands within its own year, whatever pulls it", () => {
  const made = graph({ unlinked: true });
  springs(made, { ...DEFAULTS, byYear: true }).simulation.tick(300);
  const years = yearPlaces(made.dots);
  for (const dot of made.dots) {
    assert.ok(Math.abs(dot.x - yearPlace(dot, years)) < 0.5);
    if (dot.year) assert.ok(Math.abs(dot.x - years.get(dot.year).x) <= years.get(dot.year).room / 2);
  }
});

test("no link stretches far past the longest allowed", () => {
  const made = graph();
  springs(made, { ...DEFAULTS, apart: 1, together: 0, length: 240, longest: 100 }).simulation.tick(400);
  for (const { source, target } of made.lines) if (!source.place && !target.place) assert.ok(Math.hypot(source.x - target.x, source.y - target.y) < 150);
});

test("a paper is found by its words, and kept options are read with care", () => {
  assert.deepEqual(matching(papers.values(), "lonely per").map((each) => each.id), ["e5"]);
  assert.deepEqual(matching(papers.values(), " "), []);
  const options = read('{"arrows":true,"length":9999,"dots":"big","group":"folders","pull":0.2,"other":1}');
  assert.deepEqual(differing(options), { arrows: true, group: "folders", pull: 0.2 });
  assert.deepEqual(read("not json"), DEFAULTS);
  assert.equal(DEFAULTS.curved, false);
});
