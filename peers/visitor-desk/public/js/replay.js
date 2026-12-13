// "No AI key? Watch a replay" for the visitor desk. The wording is scripted, but the
// consent card and the call to Saltline are real: after you allow it, this page opens
// Saltline's action bridge (a hidden frame on Saltline's own origin, the same bridge
// Saltline's network uses when it runs here) and reads bike availability from it.
// Declining sends nothing. Then it offers to hold the bikes: that opens Saltline's own
// window (Saltline's bridge, top-level on Saltline's origin), where the visitor types their
// name and confirms. This page gets back only the hold code and what was held.
import { ActionBridgeClient } from "../runtime/action-transport.js";
import { DESK, portGableDate } from "./desk.js";

const money = (value) => `$${Number(value).toFixed(2)}`;

/**
 * The next Saturday at least two days out, as YYYY-MM-DD. With no date, counts from today in
 * Port Gable (Pacific time), the same "today" Saltline uses; a given date is read as a calendar day.
 */
export function nextSaturday(from) {
  if (!from) {
    const [y, m, day] = portGableDate(new Date()).split("-").map(Number);
    from = new Date(y, m - 1, day);
  }
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + 2);
  while (d.getDay() !== 6) d.setDate(d.getDate() + 1);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** What the card shows of the request: its first 140 characters. */
export function consentText(request) {
  return request.length > 140 ? `${request.slice(0, 139)}…` : request;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function line(list, className, text) {
  const item = document.createElement("li");
  item.className = className;
  item.textContent = text;
  list.append(item);
  keepInView(list, item);
  return item;
}

/** In the sticky side panel (wide windows), keep the newest line in view inside the panel. */
function keepInView(list, item) {
  const panel = list.closest("#assistant");
  if (panel && panel.scrollHeight > panel.clientHeight && getComputedStyle(panel).position === "sticky") {
    panel.scrollTop = Math.max(panel.scrollTop, item.offsetTop + item.offsetHeight - panel.clientHeight + 16);
  }
}

/** Ask on the card; resolves true for Allow, false for Don't allow. */
function askConsent(list, partner, host, request) {
  const card = document.createElement("li");
  card.className = "consent";
  card.tabIndex = -1; // takes focus after a choice, so keyboard users keep their place
  const title = document.createElement("p");
  title.className = "consent-title";
  title.textContent = `Ask ${partner} (${host})?`;
  const sent = document.createElement("p");
  sent.className = "consent-sent";
  sent.textContent = `It will send: "${consentText(request)}"`;
  const note = document.createElement("p");
  note.className = "consent-note";
  note.textContent = "Nothing about you goes with it: no name, email, phone or code.";
  const allow = document.createElement("button");
  allow.type = "button";
  allow.textContent = "Allow";
  const deny = document.createElement("button");
  deny.type = "button";
  deny.className = "ghost";
  deny.textContent = "Don't allow";
  const actions = document.createElement("p");
  actions.className = "consent-actions";
  actions.append(allow, deny);
  card.append(title, sent, note, actions);
  list.append(card);
  keepInView(list, card);
  // Stacked layout (narrow screens): the card waits for a click, so bring it on screen.
  const panel = list.closest("#assistant");
  if (!panel || getComputedStyle(panel).position !== "sticky") {
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    card.scrollIntoView({ block: "nearest", behavior: calm ? "auto" : "smooth" });
  }
  allow.focus({ preventScroll: true });
  return new Promise((resolve) => {
    const done = (ok) => {
      card.focus({ preventScroll: true });
      allow.disabled = true;
      deny.disabled = true;
      card.classList.add(ok ? "allowed" : "denied");
      resolve(ok);
    };
    allow.addEventListener("click", () => done(true), { once: true });
    deny.addEventListener("click", () => done(false), { once: true });
  });
}

const PROTOCOL = "nsdeploy-actions-v1"; // the runtime's action bridge protocol

/**
 * Run one action in a partner window the visitor already opened, over the runtime's bridge
 * protocol: wait for the window's "ready", hand it a MessageChannel port, send the call and
 * wait for the answer. The window was opened in the visitor's click, so no browser blocks it.
 *
 * :param popup: The partner's bridge window.
 * :param origin: The partner's origin, the only one whose messages count.
 * :param name: The action's name.
 * :param args: Its arguments.
 * :return: A promise of the action's result; rejects if the window closes or the call fails.
 */
export function callInWindow(popup, origin, name, args, { timeoutMs = 600000, closeAfterMs = 1500 } = {}) {
  return new Promise((resolve, reject) => {
    let port = null;
    let over = false;
    const finish = (settle, value, closeLater) => {
      if (over) return;
      over = true;
      clearInterval(watch);
      clearTimeout(timer);
      window.removeEventListener("message", receive);
      port?.close();
      // Leave the result in view for a moment; the window also closes itself.
      setTimeout(() => { try { popup.close(); } catch { /* already closed */ } }, closeLater ? closeAfterMs : 0);
      settle(value);
    };
    const receive = (event) => {
      if (port || event.source !== popup || event.origin !== origin || event.data?.protocol !== PROTOCOL || event.data?.type !== "ready") return;
      const channel = new MessageChannel();
      port = channel.port1;
      port.onmessage = ({ data }) => {
        if (data?.id !== 1) return;
        if (data.ok) finish(resolve, data.value, true);
        else finish(reject, new Error(data.error), true);
      };
      popup.postMessage({ protocol: PROTOCOL, type: "connect" }, origin, [channel.port2]);
      port.postMessage({ id: 1, type: "execute", name, args, requestId: `desk-${name}-${Date.now()}` });
    };
    window.addEventListener("message", receive);
    const watch = setInterval(() => {
      if (popup.closed) finish(reject, new Error("Saltline's window was closed before it answered. Nothing was held."), false);
    }, 400);
    const timer = setTimeout(() => finish(reject, new Error("Saltline's window did not answer in time. Check Saltline's page before trying again."), false), timeoutMs);
  });
}

/**
 * Offer to hold the bikes. "Hold them" opens Saltline's window in the click itself.
 * Resolves with the open window, or null for "No thanks" or a blocked window.
 */
function offerHold(list, partner, host, url, what) {
  const card = document.createElement("li");
  card.className = "consent";
  card.tabIndex = -1;
  const title = document.createElement("p");
  title.className = "consent-title";
  title.textContent = `Hold ${what} at ${partner}?`;
  const sent = document.createElement("p");
  sent.className = "consent-sent";
  sent.textContent = `${partner} opens its own window on ${host}. You check the hold and type your name there.`;
  const note = document.createElement("p");
  note.className = "consent-note";
  note.textContent = "This page never sees your name. It gets back the hold code and what was held.";
  const hold = document.createElement("button");
  hold.type = "button";
  hold.textContent = `Open ${partner}`;
  const skip = document.createElement("button");
  skip.type = "button";
  skip.className = "ghost";
  skip.textContent = "No thanks";
  const actions = document.createElement("p");
  actions.className = "consent-actions";
  actions.append(hold, skip);
  card.append(title, sent, note, actions);
  list.append(card);
  keepInView(list, card);
  return new Promise((resolve) => {
    const done = (popup) => {
      card.focus({ preventScroll: true });
      hold.disabled = true;
      skip.disabled = true;
      card.classList.add(popup ? "allowed" : "denied");
      resolve(popup);
    };
    hold.addEventListener("click", () => {
      const popup = window.open(url, "_blank", "popup,width=640,height=720");
      if (!popup) {
        note.textContent = "Your browser blocked the window. Allow pop-ups for this page, then click again.";
        return;
      }
      done(popup);
    });
    skip.addEventListener("click", () => done(null), { once: true });
  });
}

export async function playDeskReplay(list, { delay = 900, saltline } = {}) {
  list.replaceChildren();
  const partner = DESK.partners[0];
  const origin = saltline || new URL(partner.page).origin;
  const host = new URL(origin).host;
  const date = nextSaturday();
  const later = nextSaturday(new Date(`${date}T12:00:00`)); // the Saturday after, in case
  await sleep(delay);
  line(list, "replay-you", `you: We come over from Seacrest on the 08:30 ferry on Saturday ${date}, or the next Saturday. Can two of us rent e-bikes for the day at the landing?`);
  await sleep(delay);
  line(list, "replay-agent", "desk: Saltline Cycles & Coffee rents bikes at the landing. I can ask their assistant, if you agree.");
  await sleep(delay);
  const request = `Are 2 e-bikes free for a full day on ${date} or ${later}, and what would they cost?`;
  const ok = await askConsent(list, partner.name, host, request);
  if (!ok) {
    line(list, "replay-call", "you declined: nothing was sent to Saltline.");
    line(list, "replay-agent", "desk: No problem. Saltline is at the ferry landing, right by the dock.");
    return;
  }
  const client = new ActionBridgeClient(`${origin}/bridge/action-bridge.html`, partner.name);
  let holdArgs = null;
  try {
    await client.connect();
    const catalog = await client.request("catalog");
    line(list, "replay-call", `opened ${host}/bridge in a hidden frame; Saltline shares: ${catalog.map((a) => a.name).join(", ")}`);
    let result = null;
    let day = date;
    for (day of [date, later]) {
      await sleep(delay);
      result = await client.request("execute", { name: "check_availability", args: { date: day, count: 2 }, requestId: `replay-${day}-${Date.now()}` });
      line(list, "replay-call", `calls ${host} check_availability({"date":"${day}","count":2}): ${result.ok ? "ok" : `refused, ${result.reason}`}`);
      if (!result.ok || result.bikes.find((b) => b.id === "ebike").enough) break;
    }
    await sleep(delay);
    const ebike = result.ok ? result.bikes.find((b) => b.id === "ebike") : null;
    const taken = day === later ? `Saltline doesn't have 2 e-bikes free on ${date}, but on ${later} it does. ` : "";
    if (!result.ok) {
      line(list, "replay-agent", `desk: Saltline says: ${result.reason}`);
    } else if (ebike.enough) {
      line(list, "replay-agent", `desk: ${taken}Saltline has ${ebike.free} e-bikes free on ${result.weekday} ${day} (open ${result.hours}). Two for the day is ${money(ebike.fullDayTotal)}, paid at pickup. The 08:30 from Seacrest lands at 09:05, well before their 11:00 rental cutoff. I can ask Saltline to hold them.`);
      await sleep(delay);
      holdArgs = { bike: "ebike", count: 2, date: day, duration: "full" };
    } else {
      line(list, "replay-agent", `desk: Saltline has only ${ebike.free} e-bike${ebike.free === 1 ? "" : "s"} free on either Saturday. Cruisers are a good second choice; ask on their page: ${partner.page}`);
    }
  } catch (error) {
    line(list, "replay-call", `could not reach Saltline's bridge: ${error.message}`);
  } finally {
    client.dispose();
  }
  if (holdArgs) await playHold(list, partner, origin, holdArgs);
}

/** The hold, placed for real in Saltline's own window after the visitor opens it. */
async function playHold(list, partner, origin, args) {
  const host = new URL(origin).host;
  const popup = await offerHold(list, partner.name, host, `${origin}/bridge/action-bridge.html`, `2 e-bikes for ${args.date}`);
  if (!popup) {
    line(list, "replay-agent", `desk: No problem. You can hold them on Saltline's page too: ${partner.page}`);
    return;
  }
  line(list, "replay-call", `opened ${host}/bridge in its own window; calls hold_bikes(${JSON.stringify(args)})`);
  try {
    const held = await callInWindow(popup, origin, "hold_bikes", args);
    if (held.ok) {
      line(list, "replay-call", `${host} hold_bikes: ok, code ${held.code} (no name came back)`);
      await sleep(400);
      line(list, "replay-agent", `desk: Done. Saltline is holding ${held.count} ${held.bikeName.toLowerCase()}s for ${held.date}, code ${held.code}. ${money(held.total)}, paid at pickup. ${held.policy} You can find the hold on Saltline's page with the code and your last name: ${partner.page}`);
    } else {
      line(list, "replay-call", `${host} hold_bikes: ${held.reason}`);
      line(list, "replay-agent", `desk: Nothing was held. ${held.reason.startsWith("The visitor cancelled") ? "Ask again any time." : `Saltline says: ${held.reason}`}`);
    }
  } catch (error) {
    line(list, "replay-call", `hold_bikes: ${error.message}`);
    line(list, "replay-agent", "desk: Saltline didn't confirm a hold, so nothing was held from here.");
  }
}

const button = typeof document !== "undefined" ? document.getElementById("desk-replay-play") : null;
if (button) {
  button.addEventListener("click", async () => {
    button.disabled = true;
    try {
      const manifest = await fetch("agent-manifest.json").then((r) => r.json()).catch(() => null);
      await playDeskReplay(document.getElementById("desk-replay-log"), { saltline: manifest?.allowed_peers?.[0] });
    } finally {
      button.disabled = false;
      button.textContent = "play it again";
    }
  });
}
