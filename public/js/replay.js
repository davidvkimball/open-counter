// "No AI key? Watch a replay." A scripted conversation that calls the same page actions the
// assistant's tools call (App.page.checkAvailability and App.page.fillHoldForm), for real,
// so the page's forms change as it plays. Only the assistant's wording is scripted; the
// numbers come from the shop's rules. It stops before placing a hold, which needs the
// visitor's own confirmation.
import { App, ShopPage } from "./shop.js";
import { SHOP } from "./shop-data.js";

const money = (value) => `$${value.toFixed(2)}`;

/** The next open Saturday at least two days out (or else the next open day), within the booking window. */
export function replayDate(state) {
  for (let ahead = 2; ahead <= state.bookAheadDays; ahead += 1) {
    const day = ShopPage.addDays(state.today, ahead);
    if (ShopPage.weekday(day) === 6 && SHOP.hours[6].open) return day;
  }
  for (let ahead = 1; ahead <= state.bookAheadDays; ahead += 1) {
    const day = ShopPage.addDays(state.today, ahead);
    if (SHOP.hours[ShopPage.weekday(day)].open) return day;
  }
  return state.today;
}

/** The replay as a list of steps. Each step is {who, text} or {call, args, run}. */
export function replaySteps(page) {
  const date = replayDate(page.getState());
  return [
    { who: "you", text: `We're two adults coming over on the ferry on ${date}. Any e-bikes free for the day?` },
    { call: "website_check_availability", args: { date, count: 2 }, run: () => page.checkAvailability({ date, count: 2 }) },
    {
      who: "saltline",
      text: (avail) => {
        if (!avail.ok) return avail.reason;
        const e = avail.bikes.find((b) => b.id === "ebike");
        return e.enough
          ? `Yes: ${e.free} e-bikes are free on ${avail.weekday} ${date}, and we're open ${avail.hours}. Two for a full day comes to ${money(e.fullDayTotal)}, paid at pickup. Want me to fill in a hold?`
          : `Only ${e.free} e-bike${e.free === 1 ? " is" : "s are"} free that day. Cruisers are a good second choice.`;
      },
    },
    { who: "you", text: "Yes please, full day." },
    {
      call: "website_fill_hold_form",
      args: { bike: "ebike", count: 2, date, duration: "full" },
      run: () => page.fillHoldForm({ bike: "ebike", count: 2, date, duration: "full" }),
    },
    {
      who: "saltline",
      text: (filled) => (filled.ok
        ? `Done: the hold form on this page now shows 2 e-bikes, full day, ${date}. What first and last name should I put it under? Placing the hold asks you to confirm first.`
        : filled.reason),
    },
  ];
}

/** Play the replay into a list element, one step at a time. */
export async function playReplay(list, { page = App.page, delay = 900 } = {}) {
  list.replaceChildren();
  let last = null;
  for (const step of replaySteps(page)) {
    await new Promise((resolve) => setTimeout(resolve, delay));
    const item = document.createElement("li");
    if (step.call) {
      last = step.run();
      item.className = "replay-call";
      item.textContent = `calls ${step.call}(${JSON.stringify(step.args)}): ${last.ok ? "ok" : `refused, ${last.reason}`}`;
    } else {
      item.className = step.who === "you" ? "replay-you" : "replay-agent";
      const text = typeof step.text === "function" ? step.text(last) : step.text;
      item.textContent = `${step.who}: ${text}`;
    }
    list.append(item);
    // In the side panel (wide windows) keep the newest line in view inside the panel.
    const panel = list.closest("#assistant");
    if (panel && panel.scrollHeight > panel.clientHeight && getComputedStyle(panel).position === "sticky") {
      panel.scrollTop = Math.max(panel.scrollTop, item.offsetTop + item.offsetHeight - panel.clientHeight + 16);
    }
  }
}
