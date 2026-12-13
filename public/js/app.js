// Binds the page's own forms to the shop's rules in shop.js. The assistant uses the same
// App.page object, so a hold the assistant fills in shows up in this form, and the
// other way around.
import { App, ShopPage } from "./shop.js";
import { playReplay } from "./replay.js";

const page = App.page;
const $ = (selector) => document.querySelector(selector);
const money = (value) => `$${value.toFixed(2)}`;

function formValues() {
  const form = $("#hold-form");
  return {
    bike: form.bike.value,
    count: Number(form.count.value),
    date: form.date.value,
    duration: form.duration.value,
  };
}

function renderQuote() {
  const values = formValues();
  const out = $("#hold-quote");
  if (!values.bike || !values.date) {
    out.textContent = "Choose a bike and a date to see the price.";
    return;
  }
  const quote = page.quote(values);
  out.textContent = quote.ok ? `${quote.count} x ${quote.bikeName}: ${money(quote.total)}, paid at pickup.` : quote.reason;
}

let ready = false;
// True while the visitor's own form edits run, so only the assistant's and the replay's
// fills count as agent changes.
let editing = false;
let flashTimer = 0;

/** A change that came from the assistant (or the replay), not from typing in the form:
 *  bring the form into view and flash it, so the visitor sees what the agent did. */
function showAgentChange() {
  const section = $("#hold");
  const form = $("#hold-form");
  const rect = form.getBoundingClientRect();
  // Only beside the side-by-side assistant (wide windows); on narrow screens scrolling
  // would carry the conversation out of view, and the flash is enough.
  const sideBySide = window.matchMedia("(min-width: 1240px)").matches;
  if (sideBySide && (rect.top < 0 || rect.bottom > window.innerHeight)) {
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    form.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "center" });
  }
  section.classList.remove("agent-filled");
  void section.offsetWidth;
  section.classList.add("agent-filled");
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => section.classList.remove("agent-filled"), 2000);
}

function renderForm(state) {
  const form = $("#hold-form");
  form.bike.value = state.holdForm.bike;
  form.count.value = String(state.holdForm.count);
  form.date.value = state.holdForm.date;
  form.duration.value = state.holdForm.duration;
  renderQuote();
  if (state.lastHold) {
    const h = state.lastHold;
    // Printed as a ticket stub: the code large, the details under it.
    const code = document.createElement("strong");
    code.className = "stub-code";
    code.textContent = h.code;
    const what = document.createElement("span");
    what.className = "stub-what";
    what.textContent = `Held: ${h.count} x ${h.bikeName} on ${h.date}, ${h.duration === "half" ? "half day" : "full day"}, ${money(h.total)} at pickup. Your code is ${h.code}.`;
    const policy = document.createElement("small");
    policy.textContent = h.policy;
    $("#hold-result").replaceChildren(code, what, policy);
  }
}

function renderAvailability(result) {
  const out = $("#availability-result");
  out.replaceChildren();
  if (!result.ok) {
    out.textContent = result.reason;
    return;
  }
  const caption = document.createElement("p");
  caption.textContent = `${result.weekday} ${result.date}, open ${result.hours}. For ${result.count} bike${result.count > 1 ? "s" : ""}:`;
  const list = document.createElement("ul");
  list.className = "availability";
  for (const bike of result.bikes) {
    const item = document.createElement("li");
    item.className = bike.enough ? "free" : "full";
    item.textContent = `${bike.name}: ${bike.free} free. Half day ${money(bike.halfDayTotal)}, full day ${money(bike.fullDayTotal)}.`;
    list.append(item);
  }
  out.append(caption, list);
}

/** The hero's "at the counter" panel: open or closed now, and what is free on the next
 *  day a rental can start, from the same rules the assistant reads. */
function renderToday() {
  const panel = $("#today");
  if (!panel) return;
  // Keep the shop's hour current in a tab left open (opening hours, the 11:00 rental cutoff).
  const now = ShopPage.shopClock(new Date());
  if (now.date === page.today) page.hour = now.hour;
  const state = page.getState();
  const hours = state.shop.hours[ShopPage.weekday(state.today)];
  const open = Boolean(hours.open) && page.hour >= Number(hours.open.slice(0, 2)) && page.hour < Number(hours.close.slice(0, 2));
  $("#today-status").textContent = open ? "open now" : "closed now";
  $("#today-status").classList.toggle("is-open", open);
  $("#today-hours").textContent = hours.open ? `${hours.day} ${hours.open} to ${hours.close}` : `${hours.day}: closed`;
  let avail = null;
  for (let offset = 0; offset <= state.bookAheadDays && !avail; offset++) {
    const result = page.checkAvailability({ date: ShopPage.addDays(state.today, offset), count: 1 });
    if (result.ok) avail = { ...result, offset };
  }
  const list = $("#today-bikes");
  list.replaceChildren();
  if (!avail) {
    $("#today-for").textContent = "No rental days open right now.";
  } else {
    const when = avail.offset === 0 ? "today" : avail.offset === 1 ? "tomorrow" : avail.weekday;
    $("#today-for").textContent = `Free to rent ${when} (${avail.date}):`;
    for (const bike of avail.bikes) {
      const item = document.createElement("li");
      const name = document.createElement("span");
      name.textContent = bike.name;
      const count = document.createElement("b");
      count.textContent = String(bike.free);
      item.append(name, count);
      if (bike.free === 0) item.className = "none";
      list.append(item);
    }
  }
  panel.hidden = false;
}

function init() {
  const state = page.getState();
  for (const input of document.querySelectorAll('input[type="date"]')) {
    input.min = state.today;
    input.max = ShopPage.addDays(state.today, state.bookAheadDays);
  }
  $("#availability-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    renderAvailability(page.checkAvailability({ date: form.date.value, count: Number(form.count.value) }));
  });
  const hold = $("#hold-form");
  hold.addEventListener("change", () => {
    editing = true;
    try { onHoldEdit(); } finally { editing = false; }
  });
  function onHoldEdit() {
    const values = formValues();
    if (values.bike && values.date) {
      const result = page.fillHoldForm(values);
      if (!result.ok) $("#hold-quote").textContent = result.reason;
    } else {
      renderQuote();
    }
  }
  hold.addEventListener("submit", (event) => {
    event.preventDefault();
    editing = true;
    try { onHoldSubmit(); } finally { editing = false; }
  });
  function onHoldSubmit() {
    // Hold exactly what the form shows: if the shop refuses the shown values, stop here.
    const shown = page.fillHoldForm(formValues());
    if (!shown.ok) {
      $("#hold-result").textContent = shown.reason;
      return;
    }
    const result = page.placeHold({ name: hold.elements.namedItem("customer").value });
    if (!result.ok) $("#hold-result").textContent = result.reason;
  }
  $("#lookup-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const result = page.lookUpHold({ code: form.code.value, lastName: form.lastName.value });
    $("#lookup-result").textContent = result.ok
      ? `${result.code}: ${result.count} x ${result.bikeName} on ${result.date}, ${result.duration === "half" ? "half day" : "full day"}, ${money(result.total)} at pickup. Status: ${result.status}. ${result.policy}`
      : result.reason;
  });
  // "Watch the agent work": open the replay and start it (also for a #replay link).
  const startReplay = () => {
    const details = $("#replay");
    details.open = true;
    const play = $("#replay-play");
    if (!play.disabled) play.click();
  };
  // The replay asks with the same dialog the live assistant uses, not the browser's confirm box.
  // Loaded only when the replay asks: a static import would make the whole page wait for the
  // assistant runtime to boot (site.js awaits AssistantMount.start()).
  const replayConfirm = async (message, step) => {
    const { AssistantMount } = await import("../site.js");
    const action = String(step?.call ?? "").replace(/^website_/, "");
    if (!Object.hasOwn(AssistantMount.DIALOGS, action)) return window.confirm(message);
    const content = AssistantMount.dialogContent({ action, origin: location.origin, effect: "irreversible", arguments: step.args });
    if (content.refusal) return true; // the call itself then shows why it was refused
    return new Promise((resolve) => AssistantMount.openDialog(content, resolve));
  };
  $("#watch")?.addEventListener("click", () => setTimeout(startReplay, 0));
  if (location.hash === "#replay") setTimeout(startReplay, 300);
  $("#replay-play").addEventListener("click", async (event) => {
    const button = event.currentTarget;
    // The replay fills the hold form; keep the visitor from submitting it mid-replay.
    const submit = hold.querySelector('button[type="submit"], button:not([type])');
    button.disabled = true;
    if (submit) submit.disabled = true;
    try {
      await playReplay($("#replay-log"), { confirm: replayConfirm });
    } finally {
      button.disabled = false;
      if (submit) submit.disabled = false;
      button.textContent = "play it again";
    }
  });
  page.onChange(renderForm);
  page.onChange(renderToday);
  setInterval(renderToday, 60_000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) renderToday(); });
  renderForm(state);
  renderToday();
  ready = true;
  // Every fill the assistant or the replay makes (even with the values already shown)
  // flashes the form, so the visitor sees the agent act on the page.
  const fill = page.fillHoldForm.bind(page);
  page.fillHoldForm = (args) => {
    const result = fill(args);
    if (result.ok && ready && !editing) showAgentChange();
    return result;
  };
}

init();
