// The visitor desk's no-key replay: the date it asks about and what its consent card shows.
// (The cross-origin call itself goes through the official ActionBridgeClient; it was checked
// in a browser with Saltline served on a second origin.)
import assert from "node:assert/strict";
import test from "node:test";
import { consentText, nextSaturday } from "../peers/visitor-desk/public/js/replay.js";

test("the desk replay asks about the next Saturday at least two days out", () => {
  assert.equal(nextSaturday(new Date(2026, 11, 6)), "2026-12-12"); // Sunday
  assert.equal(nextSaturday(new Date(2026, 11, 10)), "2026-12-12"); // Thursday, two days before
  assert.equal(nextSaturday(new Date(2026, 11, 11)), "2026-12-19"); // Friday: tomorrow is too soon
  assert.equal(nextSaturday(new Date(2026, 11, 29)), "2027-01-02"); // across the new year
  assert.equal(nextSaturday(new Date("2026-12-12T12:00:00")), "2026-12-19"); // the Saturday after a Saturday
});

test("the consent card shows the request, cut to 140 characters", () => {
  const short = "Are 2 e-bikes free for a full day on 2026-12-12, and what would they cost?";
  assert.equal(consentText(short), short);
  const long = "x".repeat(200);
  assert.equal(consentText(long).length, 140);
  assert.ok(consentText(long).endsWith("…"));
});

test("the desk's today is Port Gable's date (Pacific), wherever the visitor is", async () => {
  const { portGableDate } = await import("../peers/visitor-desk/public/js/desk.js");
  // 06:30 UTC on Dec 12 is still the evening of Dec 11 in Port Gable.
  assert.equal(portGableDate(new Date("2026-12-12T06:30:00Z")), "2026-12-11");
  assert.equal(portGableDate(new Date("2026-12-12T20:00:00Z")), "2026-12-12");
});
