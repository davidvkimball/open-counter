// The no-key replay runs the real page actions; only the wording is scripted.
import assert from "node:assert/strict";
import test from "node:test";
import { ShopPage } from "../public/js/shop.js";
import { replayDate, replaySteps, REPLAY_NAME } from "../public/js/replay.js";

test("the replay picks an open Saturday ahead and its actions really change the page", () => {
  const page = new ShopPage("2026-12-06"); // a Sunday
  assert.equal(replayDate(page.getState()), "2026-12-12");
  let last = null;
  const said = [];
  const confirmations = [];
  for (const step of replaySteps(page)) {
    if (step.call) {
      if (step.confirm) confirmations.push(step.confirm());
      if (step.call === "website_place_hold") {
        assert.deepEqual(page.getState().holdForm, { bike: "ebike", count: 2, date: "2026-12-12", duration: "full" });
      }
      last = step.run();
      assert.equal(last.ok, true, `${step.call} should succeed: ${last.reason}`);
    } else {
      said.push(typeof step.text === "function" ? step.text(last) : step.text);
    }
  }
  assert.match(said.join("\n"), /e-bikes are free on Saturday 2026-12-12/);
  assert.match(said.join("\n"), /Bluff Road: 14 miles/, "the ride planner is asked");
  assert.match(said.join("\n"), /hold form on this page now shows 2 e-bikes/);
  assert.equal(confirmations.length, 1, "only placing the hold asks for confirmation");
  assert.match(confirmations[0], /2 x Electric bike, full day, 2026-12-12\n\$140\.00 paid at pickup, under Sam Ortiz/);
  const hold = page.getState().lastHold;
  assert.equal(hold.name, REPLAY_NAME);
  assert.match(hold.code, /^SL-\d{4}$/);
  assert.match(said.at(-1), new RegExp(`Your code is ${hold.code}`));
});

test("when that Saturday's e-bikes are taken, the replay asks about the next Saturday", () => {
  const page = new ShopPage("2026-12-06");
  page.fillHoldForm({ bike: "ebike", count: 4, date: "2026-12-12", duration: "full" });
  assert.equal(page.placeHold({ name: "Ada Lovelace" }).ok, true);
  assert.equal(replayDate(page.getState(), page), "2026-12-19");
  const fill = replaySteps(page).find((s) => s.call === "website_fill_hold_form");
  assert.equal(fill.run().ok, true);
});

test("the replay runs to a placed hold whatever weekday it is played on", () => {
  for (let day = 6; day <= 12; day++) {
    const today = `2026-12-${String(day).padStart(2, "0")}`;
    const page = new ShopPage(today);
    let last = null;
    for (const step of replaySteps(page)) {
      if (!step.call) continue;
      last = step.run();
      assert.equal(last.ok, true, `${today} ${step.call}: ${last.reason}`);
    }
    assert.match(last.code, /^SL-\d{4}$/);
  }
});

test("a replay hold is not saved, so it is gone after a reload, and replaying again still works", () => {
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) };
  const page = new ShopPage("2026-12-06", 8, storage);
  for (let round = 0; round < 3; round++) {
    let last = null;
    for (const step of replaySteps(page)) if (step.call) last = step.run();
    assert.equal(last.ok, true, `replay ${round + 1}: ${last.reason}`);
  }
  assert.equal(store.get(ShopPage.HOLDS_KEY) ?? null, null, "replay holds were saved");
  assert.equal(new ShopPage("2026-12-06", 8, storage).freeCount("ebike", "2026-12-12"), 4);
});

test("no confirmation dialog when the hold would be refused", () => {
  const page = new ShopPage("2026-12-06");
  const place = replaySteps(page).find((s) => s.call === "website_place_hold");
  assert.equal(place.confirm(), null); // the form is empty, so there is nothing to confirm
});
