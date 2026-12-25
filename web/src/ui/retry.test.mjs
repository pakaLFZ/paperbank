import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { retry } from "./retry.ts";

const settle = () => new Promise((done) => setImmediate(done));

test("a failed page asks again once the server answers, then ever more seldom, until it is stopped", async () => {
  mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const pass = async (seconds) => {
    for (let n = 0; n < seconds; n += 1) {
      mock.timers.tick(1000);
      await settle();
    }
  };
  let up = false;
  let asked = 0;
  const stop = retry(async () => up, () => (asked += 1));
  await pass(5);
  assert.equal(asked, 0);
  up = true;
  await pass(1);
  assert.equal(asked, 1);
  await pass(10);
  assert.ok(asked >= 2 && asked <= 4);
  await pass(300);
  assert.ok(asked < 16);
  stop();
  const before = asked;
  await pass(100);
  assert.equal(asked, before);
  mock.timers.reset();
});
