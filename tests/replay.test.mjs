// The no-key replay runs the real page actions; only the wording is scripted.
import assert from "node:assert/strict";
import test from "node:test";
import { ShopPage } from "../public/js/shop.js";
import { replayDate, replaySteps } from "../public/js/replay.js";

test("the replay picks an open Saturday ahead and its actions really change the page", () => {
  const page = new ShopPage("2026-12-06"); // a Sunday
  assert.equal(replayDate(page.getState()), "2026-12-12");
  let last = null;
  const said = [];
  for (const step of replaySteps(page)) {
    if (step.call) {
      last = step.run();
      assert.equal(last.ok, true, `${step.call} should succeed: ${last.reason}`);
    } else {
      said.push(typeof step.text === "function" ? step.text(last) : step.text);
    }
  }
  assert.deepEqual(page.getState().holdForm, { bike: "ebike", count: 2, date: "2026-12-12", duration: "full" });
  assert.match(said[1], /e-bikes are free on Saturday 2026-12-12/);
  assert.match(said[3], /hold form on this page now shows 2 e-bikes/);
  assert.equal(page.getState().lastHold, null, "the replay never places a hold");
});
