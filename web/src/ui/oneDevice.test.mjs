import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { refreshBanks } from "./bootBanks.ts";
import { reach } from "./reach.ts";

test("a start contacts only the chosen device", async () => {
  const asked = [];
  const banks = [];
  for (const key of ["local", "lab", "cluster"]) banks.push({ key, label: "", kind: key === "local" ? "local" : "ssh", server: `http://127.0.0.1/${key}`, place: key, state: "idle" });
  globalThis.window = {
    __PAPERBANK_BANKS__: banks,
    __PAPERBANK_BANK__: "local",
    __TAURI_INTERNALS__: {
      invoke: async (command, args) => {
        asked.push([command, args?.key]);
        return command === "bank_states" ? banks : null;
      },
    },
  };
  globalThis.localStorage = { getItem: () => "lab" };
  await refreshBanks();
  assert.deepEqual(asked, [["bank_states", undefined], ["bank_use", "lab"]]);
  assert.equal(window.__PAPERBANK_SERVER__, "http://127.0.0.1/lab");
});

function device(states) {
  const seen = { connects: 0, said: 0, state: states[0] };
  const way = {
    answers: async () => seen.state === "ready",
    state: async () => seen.state,
    connect: async () => {
      seen.connects += 1;
      seen.state = "connecting";
      setTimeout(() => (seen.state = states[1]), 1000);
    },
  };
  return { seen, way, say: () => (seen.said += 1) };
}

test("a device something needs is connected then, once, and the window says so", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const settle = () => new Promise((done) => setImmediate(done));
  for (const [states, up, connects] of [[["idle", "ready"], true, 1], [["idle", "failed"], false, 1], [["ready"], true, 0]]) {
    const { seen, way, say } = device(states);
    const answer = reach(way, say);
    for (let n = 0; n < 5; n += 1) {
      await settle();
      mock.timers.tick(700);
    }
    assert.equal(await answer, up);
    assert.equal(seen.connects, connects);
    assert.equal(seen.said, connects);
  }
  mock.timers.reset();
});
