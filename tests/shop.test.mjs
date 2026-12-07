// The shop's date rules: real dates only, and no same-day hold after the 11:00 start cutoff.
import assert from "node:assert/strict";
import test from "node:test";
import { ShopPage } from "../public/js/shop.js";

test("impossible dates are refused, so two spellings of one day can't double-book", () => {
  const page = new ShopPage("2026-12-05");
  assert.equal(page.dateRefusal("2026-12-32")?.field, "date");
  assert.equal(page.dateRefusal("2026-02-30")?.field, "date");
});

test("a same-day hold is fine in the morning and refused from 11:00 shop time", () => {
  const day = "2026-12-05"; // a Saturday, open
  assert.equal(new ShopPage(day, 9).dateRefusal(day), null);
  assert.match(new ShopPage(day, 11).dateRefusal(day).reason, /11:00/);
  assert.equal(new ShopPage(day, 17).dateRefusal("2026-12-06"), null, "tomorrow is still fine");
});

test("today is taken from the shop's time zone, not the visitor's", () => {
  // 2026-12-06 06:30 UTC is still Dec 5, 22:30 in Port Gable (Pacific time).
  assert.deepEqual(ShopPage.shopClock(new Date("2026-12-06T06:30:00Z")), { date: "2026-12-05", hour: 22 });
});

test("a visitor's own hold survives a reload; seeded and past holds are not saved", () => {
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const first = new ShopPage("2026-12-06", 9, storage);
  assert.equal(first.fillHoldForm({ bike: "cruiser", count: 1, date: "2026-12-12", duration: "half" }).ok, true);
  const placed = first.placeHold({ name: "Ada Lovelace", expectedVersion: first.version });
  assert.equal(placed.ok, true, placed.reason);
  assert.equal(JSON.parse(store.get(ShopPage.HOLDS_KEY)).length, 1);
  const reloaded = new ShopPage("2026-12-06", 9, storage);
  assert.equal(reloaded.lookUpHold({ code: placed.code, lastName: "lovelace" }).ok, true);
  const later = new ShopPage("2026-12-13", 9, storage);
  assert.equal(later.lookUpHold({ code: placed.code, lastName: "Lovelace" }).ok, false, "past holds are dropped");
  store.set(ShopPage.HOLDS_KEY, "not json");
  assert.doesNotThrow(() => new ShopPage("2026-12-06", 9, storage));
});

test("saved holds must pass the hold rules, and two tabs' holds are merged", () => {
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const bad = [
    { code: "SL-1111", lastName: "X", bike: "ebike", count: -50, date: "2026-12-12", duration: "full", status: "held" },
    { code: "SL-2222", lastName: "X", bike: "ebike", count: 1, date: "2027-12-12", duration: "full", status: "held" },
    { code: "SL-3333", lastName: "X", bike: "ebike", count: 1, date: "2026-12-12", duration: "full", status: "cancelled" },
  ];
  store.set(ShopPage.HOLDS_KEY, JSON.stringify(bad));
  const page = new ShopPage("2026-12-06", 9, storage);
  for (const h of bad) assert.equal(page.lookUpHold({ code: h.code, lastName: "X" }).ok, false, h.code);
  store.delete(ShopPage.HOLDS_KEY);
  const a = new ShopPage("2026-12-06", 9, storage);
  const b = new ShopPage("2026-12-06", 9, storage);
  a.fillHoldForm({ bike: "cruiser", count: 1, date: "2026-12-12", duration: "half" });
  const ha = a.placeHold({ name: "Ann Lee", expectedVersion: a.version });
  b.fillHoldForm({ bike: "kids", count: 1, date: "2026-12-12", duration: "half" });
  const hb = b.placeHold({ name: "Bo Park", expectedVersion: b.version });
  const c = new ShopPage("2026-12-06", 9, storage);
  assert.equal(c.lookUpHold({ code: ha.code, lastName: "Lee" }).ok, true);
  assert.equal(c.lookUpHold({ code: hb.code, lastName: "Park" }).ok, true);
});
