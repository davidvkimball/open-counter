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

function renderForm(state) {
  const form = $("#hold-form");
  form.bike.value = state.holdForm.bike;
  form.count.value = String(state.holdForm.count);
  form.date.value = state.holdForm.date;
  form.duration.value = state.holdForm.duration;
  renderQuote();
  if (state.lastHold) {
    const h = state.lastHold;
    $("#hold-result").textContent = `Held: ${h.count} x ${h.bikeName} on ${h.date}, ${h.duration === "half" ? "half day" : "full day"}, ${money(h.total)} at pickup. Your code is ${h.code}. ${h.policy}`;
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
    const values = formValues();
    if (values.bike && values.date) {
      const result = page.fillHoldForm(values);
      if (!result.ok) $("#hold-quote").textContent = result.reason;
    } else {
      renderQuote();
    }
  });
  hold.addEventListener("submit", (event) => {
    event.preventDefault();
    // Hold exactly what the form shows: if the shop refuses the shown values, stop here.
    const shown = page.fillHoldForm(formValues());
    if (!shown.ok) {
      $("#hold-result").textContent = shown.reason;
      return;
    }
    const result = page.placeHold({ name: hold.elements.namedItem("customer").value });
    if (!result.ok) $("#hold-result").textContent = result.reason;
  });
  $("#lookup-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const result = page.lookUpHold({ code: form.code.value, lastName: form.lastName.value });
    $("#lookup-result").textContent = result.ok
      ? `${result.code}: ${result.count} x ${result.bikeName} on ${result.date}, ${result.duration === "half" ? "half day" : "full day"}, ${money(result.total)} at pickup. Status: ${result.status}. ${result.policy}`
      : result.reason;
  });
  $("#replay-play").addEventListener("click", async (event) => {
    const button = event.currentTarget;
    // The replay fills the hold form; keep the visitor from submitting it mid-replay.
    const submit = hold.querySelector('button[type="submit"], button:not([type])');
    button.disabled = true;
    if (submit) submit.disabled = true;
    try {
      await playReplay($("#replay-log"));
    } finally {
      button.disabled = false;
      if (submit) submit.disabled = false;
      button.textContent = "play it again";
    }
  });
  page.onChange(renderForm);
  renderForm(state);
}

init();
