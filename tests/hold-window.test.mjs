// The one write Saltline shares: the visitor desk's assistant asks for a hold, and Saltline's
// own window places it with the page's rules. (The window itself was checked in a browser.)
import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { HoldWindow } from "../public/bridge/hold-window.js";
import { ShopPage } from "../public/js/shop.js";

class MemoryStorage {
  constructor() { this.items = new Map(); }
  getItem(key) { return this.items.has(key) ? this.items.get(key) : null; }
  setItem(key, value) { this.items.set(key, String(value)); }
}

// Dec 12, 2026 is a Saturday; Dec 19 is the next one.
const TODAY = "2026-12-12";
// The desk's origin as Saltline names it (set-partner-origin rewrites both together).
const manifestUrl = new URL("../public/agent-manifest.json", import.meta.url);
const DESK = JSON.parse(await readFile(manifestUrl, "utf8")).allowed_peers[0];

test("hold_bikes is shared only with the desk, confirms in Saltline's window and never takes a name", () => {
  const def = HoldWindow.definition();
  assert.equal(def.name, "hold_bikes");
  assert.equal(def.effect, "irreversible");
  assert.equal(def.availability, "bridge");
  assert.equal(def.confirmsInWindow, true);
  assert.deepEqual(def.callerOrigins, [DESK]);
  assert.ok(!def.callerOrigins.includes("*"));
  assert.deepEqual(Object.keys(def.inputSchema.properties).sort(), ["bike", "count", "date", "duration"]);
  assert.deepEqual(def.inputSchema.properties.bike.enum, ShopPage.bikeIds());
  assert.equal(typeof def.execute, "function");
});

test("the manifest lists hold_bikes, and its caller is the desk Saltline already names", async () => {
  const manifest = JSON.parse(await readFile(new URL("../public/agent-manifest.json", import.meta.url), "utf8"));
  assert.ok(manifest.actions.agentTools.includes("hold_bikes"));
  assert.deepEqual(HoldWindow.CALLERS, manifest.allowed_peers);
});

test("the bridge registers hold_bikes next to the public reads", async () => {
  const { registerActions } = await import("../public/bridge/bridge-actions.js");
  const names = [];
  await registerActions({ register: (d) => names.push([d.name, d.callerOrigins]) });
  assert.deepEqual(names.map(([n]) => n), ["get_shop_state", "check_availability", "hold_bikes"]);
  assert.deepEqual(names[2][1], [DESK]);
});

test("start() refuses with Saltline's reason before any form", async () => {
  const refused = await HoldWindow.start({ bike: "ebike", count: 2, date: "2026-12-15", duration: "full" }, { callerOrigin: DESK });
  // Today is real here, so any refusal works: a past or closed day, or one too far ahead.
  assert.equal(refused.ok, false);
  assert.equal(typeof refused.reason, "string");
});

test("a request the shop would refuse gets Saltline's reason and no window", () => {
  const page = new ShopPage(TODAY, 8);
  const closedDay = HoldWindow.check({ bike: "ebike", count: 2, date: "2026-12-15", duration: "full" }, page);
  assert.equal(closedDay.ok, false);
  assert.match(closedDay.reason, /closed on Tuesdays/);
  const tooMany = HoldWindow.check({ bike: "tandem", count: 6, date: "2026-12-19", duration: "full" }, page);
  assert.equal(tooMany.ok, false);
  assert.equal(tooMany.field, "count");
  const fine = HoldWindow.check({ bike: "ebike", count: 2, date: "2026-12-19", duration: "full" }, page);
  assert.equal(fine.ok, true);
  assert.equal(fine.total, fine.each * 2);
});

test("the window places the hold with the page's rules and returns the code without the name", () => {
  const storage = new MemoryStorage();
  const args = { bike: "ebike", count: 2, date: "2026-12-19", duration: "half" };
  const result = HoldWindow.place(args, "Sam Ortiz", new ShopPage(TODAY, 8, storage));
  assert.equal(result.ok, true);
  assert.match(result.code, /^SL-\d{4}$/);
  assert.equal(result.count, 2);
  assert.equal(result.duration, "half");
  assert.ok(!JSON.stringify(result).includes("Ortiz"), "the partner never gets the name");
  assert.ok(!JSON.stringify(result).includes("Sam"));
  // Saltline's page, in the same browser, finds the hold and counts it.
  const later = new ShopPage(TODAY, 8, storage);
  const found = later.lookUpHold({ code: result.code, lastName: "ortiz" });
  assert.equal(found.ok, true);
  assert.equal(found.total, result.total);
  const before = new ShopPage(TODAY, 8).freeCount("ebike", "2026-12-19");
  assert.equal(later.freeCount("ebike", "2026-12-19"), before - 2);
});

test("a missing last name is asked for again; bikes taken meanwhile end the request", () => {
  const storage = new MemoryStorage();
  const args = { bike: "ebike", count: 2, date: "2026-12-19", duration: "full" };
  const noLast = HoldWindow.place(args, "Sam", new ShopPage(TODAY, 8, storage));
  assert.equal(noLast.ok, false);
  assert.equal(noLast.field, "name");
  assert.equal(storage.getItem(ShopPage.HOLDS_KEY), null, "nothing saved");
  // Another tab holds every free e-bike that day before the visitor confirms.
  const other = new ShopPage(TODAY, 8, storage);
  const free = other.freeCount("ebike", "2026-12-19");
  other.fillHoldForm({ bike: "ebike", count: free, date: "2026-12-19", duration: "full" });
  assert.equal(other.placeHold({ name: "Alex Kim" }).ok, true);
  const taken = HoldWindow.place(args, "Sam Ortiz", new ShopPage(TODAY, 8, storage));
  assert.equal(taken.ok, false);
  assert.equal(taken.field, "count");
});

test("the window shows the bikes, the weekday, the length and the total", () => {
  const quote = new ShopPage(TODAY, 8).quote({ bike: "cruiser", count: 2, date: "2026-12-19", duration: "full" });
  const lines = Object.fromEntries(HoldWindow.summaryLines(quote));
  assert.match(lines.Bikes, /^2 x /);
  assert.match(lines.Date, /^Saturday 2026-12-19/);
  assert.match(lines.Length, /full day/);
  assert.match(lines.Total, /paid at pickup/);
  for (const value of Object.values(lines)) assert.ok(!value.includes("—"), "no em dashes");
});

test("the window names the calling site by host", () => {
  assert.equal(HoldWindow.hostOf("https://desk.example.com"), "desk.example.com");
  assert.equal(HoldWindow.hostOf(undefined), "another site");
});
