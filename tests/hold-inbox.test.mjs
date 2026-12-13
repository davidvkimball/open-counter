// The optional hold inbox: off by default; when the owner turns it on, each real hold
// (page form, assistant, or the desk's hold window) is posted to the shop's form service.
import assert from "node:assert/strict";
import test from "node:test";
import { holdFields, sendHoldToShop } from "../public/js/hold-inbox.js";
import { SHOP } from "../public/js/shop-data.js";
import { ShopPage } from "../public/js/shop.js";
import { HoldWindow } from "../public/bridge/hold-window.js";

const TODAY = "2026-12-12";
const ARGS = { bike: "cruiser", count: 2, date: "2026-12-19", duration: "half" };

test("the inbox is off by default, so holds stay in the visitor's browser", async () => {
  assert.equal(SHOP.holdInbox, null);
  assert.equal(await sendHoldToShop({ code: "SL-1000" }), false);
});

test("the shop gets the code, the name, the bikes, the date, the length and the total", () => {
  const page = new ShopPage(TODAY, 8);
  page.fillHoldForm(ARGS);
  const held = page.placeHold({ name: "Sam Ortiz" });
  const fields = holdFields(held);
  assert.equal(fields["form-name"], "hold");
  assert.equal(fields.code, held.code);
  assert.equal(fields.name, "Sam Ortiz");
  assert.match(fields.bikes, /^2 x /);
  assert.equal(fields.date, "2026-12-19");
  assert.equal(fields.length, "half day");
  assert.match(fields.total, /^\$\d+\.\d{2} at pickup$/);
});

test("with Netlify Forms on, a hold is posted to the shop's own site", async (t) => {
  const posts = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    posts.push({ url, init });
    return { ok: true };
  });
  globalThis.location = new URL("https://saltline.example.com/bridge/action-bridge.html");
  t.after(() => { delete globalThis.location; });
  const ok = await sendHoldToShop({ code: "SL-1234", name: "Sam Ortiz", count: 2, bikeName: "Beach cruiser", date: "2026-12-19", duration: "full", total: 70 }, "netlify");
  assert.equal(ok, true);
  assert.equal(posts.length, 1);
  assert.equal(posts[0].url, "https://saltline.example.com/");
  assert.equal(posts[0].init.method, "POST");
  const body = new URLSearchParams(posts[0].init.body);
  assert.equal(body.get("form-name"), "hold");
  assert.equal(body.get("code"), "SL-1234");
  assert.equal(body.get("total"), "$70.00 at pickup");
});

test("a failed post never throws, and the hold still stands", async (t) => {
  t.mock.method(globalThis, "fetch", async () => { throw new Error("offline"); });
  globalThis.location = new URL("https://saltline.example.com/");
  t.after(() => { delete globalThis.location; });
  assert.equal(await sendHoldToShop({ code: "SL-1", count: 1, total: 1 }, "netlify"), false);
  assert.equal(await sendHoldToShop({ code: "SL-1", count: 1, total: 1 }, "not a url"), false);
});

test("real holds are sent, a replay's demo hold is not, and the desk's window sends its hold too", () => {
  const sent = [];
  const page = new ShopPage(TODAY, 8, null, (hold) => sent.push(hold));
  page.fillHoldForm(ARGS);
  page.placeHold({ name: "Sam Ortiz" });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].name, "Sam Ortiz");
  page.fillHoldForm(ARGS);
  page.placeHold({ name: "Demo Visitor", remember: false });
  assert.equal(sent.length, 1, "the replay's hold stays out of the shop's inbox");
  const viaWindow = [];
  const result = HoldWindow.place(ARGS, "Alex Kim", new ShopPage(TODAY, 8, null, (hold) => viaWindow.push(hold)));
  assert.equal(result.ok, true);
  assert.equal(viaWindow.length, 1);
  assert.equal(viaWindow[0].code, result.code);
  assert.ok(!JSON.stringify(result).includes("Kim"), "the desk still never gets the name");
});
