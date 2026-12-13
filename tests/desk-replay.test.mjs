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

// callInWindow speaks the runtime's bridge protocol to Saltline's window. This fake window
// answers the way serveActionBridge does: "ready" to the opener, then a port on "connect".
function fakeBridgeWindow(origin, answer) {
  const popup = { closed: false, calls: [], close() { this.closed = true; } };
  popup.postMessage = (data, targetOrigin, ports) => {
    assert.equal(targetOrigin, origin, "messages go only to Saltline's origin");
    if (data?.type !== "connect") return;
    const port = ports[0];
    port.onmessage = ({ data: request }) => {
      popup.calls.push(request);
      const value = answer(request);
      if (value) port.postMessage({ id: request.id, ...value });
    };
  };
  popup.announce = (fromOrigin = origin) => {
    const event = new Event("message");
    Object.assign(event, { source: popup, origin: fromOrigin, data: { protocol: "nsdeploy-actions-v1", type: "ready" } });
    globalThis.window.dispatchEvent(event);
  };
  return popup;
}

test("callInWindow sends one hold_bikes call to Saltline's window and returns its answer", async (t) => {
  globalThis.window ||= new EventTarget();
  const { callInWindow } = await import("../peers/visitor-desk/public/js/replay.js");
  const origin = "http://127.0.0.1:8080";
  const popup = fakeBridgeWindow(origin, () => ({ ok: true, value: { ok: true, code: "SL-1234" } }));
  const args = { bike: "ebike", count: 2, date: "2026-12-19", duration: "full" };
  const pending = callInWindow(popup, origin, "hold_bikes", args, { closeAfterMs: 0 });
  popup.announce("http://evil.example"); // another origin's "ready" is ignored
  assert.equal(popup.calls.length, 0);
  popup.announce();
  popup.announce(); // a repeated "ready" does not send the call twice
  const result = await pending;
  assert.deepEqual(result, { ok: true, code: "SL-1234" });
  assert.equal(popup.calls.length, 1);
  assert.equal(popup.calls[0].type, "execute");
  assert.equal(popup.calls[0].name, "hold_bikes");
  assert.deepEqual(popup.calls[0].args, args);
  assert.match(popup.calls[0].requestId, /^desk-hold_bikes-\d+$/);
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(popup.closed, true, "the window is closed after the answer");
});

test("callInWindow reports a refused call, and a window closed before it answers", async () => {
  globalThis.window ||= new EventTarget();
  const { callInWindow } = await import("../peers/visitor-desk/public/js/replay.js");
  const origin = "http://127.0.0.1:8080";
  const refusing = fakeBridgeWindow(origin, () => ({ ok: false, error: "Action is not exposed to this caller." }));
  const refused = callInWindow(refusing, origin, "hold_bikes", {}, { closeAfterMs: 0 });
  refusing.announce();
  await assert.rejects(refused, /not exposed/);
  const silent = fakeBridgeWindow(origin, () => null);
  const closed = callInWindow(silent, origin, "hold_bikes", {}, { closeAfterMs: 0 });
  silent.announce();
  silent.closed = true; // the visitor closes Saltline's window
  await assert.rejects(closed, /closed before it answered\. Nothing was held/);
});
