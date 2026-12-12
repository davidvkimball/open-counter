// "No AI key? Watch a replay" for the visitor desk. The wording is scripted, but the
// consent card and the call to Saltline are real: after you allow it, this page opens
// Saltline's action bridge (a hidden frame on Saltline's own origin, the same bridge
// Saltline's network uses when it runs here) and reads bike availability from it.
// Declining sends nothing.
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
      line(list, "replay-agent", `desk: ${taken}Saltline has ${ebike.free} e-bikes free on ${result.weekday} ${day} (open ${result.hours}). Two for the day is ${money(ebike.fullDayTotal)}, paid at pickup. The 08:30 from Seacrest lands at 09:05, well before their 11:00 rental cutoff. To hold them, use Saltline's page: ${partner.page}`);
    } else {
      line(list, "replay-agent", `desk: Saltline has only ${ebike.free} e-bike${ebike.free === 1 ? "" : "s"} free on either Saturday. Cruisers are a good second choice; ask on their page: ${partner.page}`);
    }
  } catch (error) {
    line(list, "replay-call", `could not reach Saltline's bridge: ${error.message}`);
  } finally {
    client.dispose();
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
