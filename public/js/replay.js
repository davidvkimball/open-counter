// "No AI key? Watch a replay." A scripted conversation that calls the same page actions the
// assistant's tools call (App.page.checkAvailability and App.page.fillHoldForm), for real,
// so the page's forms change as it plays. The assistant's wording and the ride planner's
// reply are scripted (no model runs); the numbers come from the shop's rules. It ends by placing the hold, but only after the
// visitor confirms it in a dialog, as with the live assistant; declining holds nothing.
import { App, ShopPage } from "./shop.js";
import { SHOP, ROUTES } from "./shop-data.js";

/** The name the replay's visitor gives for the hold. */
export const REPLAY_NAME = "Sam Ortiz";

const money = (value) => `$${value.toFixed(2)}`;

/** The first open Saturday at least two days out with 2 e-bikes free (or else the first
 *  open day with 2 free, or else the first Saturday), within the booking window. Without a
 *  page it ignores what is free. */
export function replayDate(state, page = null) {
  const free = (day) => !page || page.freeCount("ebike", day) >= 2;
  const days = [];
  for (let ahead = 1; ahead <= state.bookAheadDays; ahead += 1) days.push(ShopPage.addDays(state.today, ahead));
  const saturdays = days.filter((day, i) => i >= 1 && ShopPage.weekday(day) === 6 && SHOP.hours[6].open);
  const open = days.filter((day) => SHOP.hours[ShopPage.weekday(day)].open);
  return saturdays.find(free) || open.find(free) || saturdays[0] || open[0] || state.today;
}

/** The replay as a list of steps. Each step is {who, text} or {call, args, run}. */
export function replaySteps(page) {
  const date = replayDate(page.getState(), page);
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
    { who: "you", text: "Which ride is worth it on e-bikes?" },
    {
      delegate: "ride_planner",
      args: { request: "Route for 2 adults on e-bikes for a full day from the ferry landing." },
      text: () => {
        const ride = ROUTES.find((r) => /e-bike/i.test(r.note)) || ROUTES[0];
        return `${ride.name}: ${ride.miles} miles, ${ride.climb}. ${ride.note}`;
      },
    },
    { who: "saltline", text: () => {
      const ride = ROUTES.find((r) => /e-bike/i.test(r.note)) || ROUTES[0];
      return `My ride planner suggests ${ride.name}, ${ride.miles} miles with ${ride.climb}; the e-bikes make it easy. Shall I fill in a hold for 2 e-bikes, full day?`;
    } },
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
    { who: "you", text: `${REPLAY_NAME}.` },
    {
      call: "website_place_hold",
      args: { name: REPLAY_NAME },
      confirm: () => {
        const quote = page.quote(page.getState().holdForm);
        // Nothing to confirm when the hold would be refused: the call then shows why.
        return quote.ok
          ? `Place this hold?\n\n${quote.count} x ${quote.bikeName}, ${quote.duration === "half" ? "half day" : "full day"}, ${quote.date}\n${money(quote.total)} paid at pickup, under ${REPLAY_NAME}.\n\n(A demo shop: no real hold is made.)`
          : null;
      },
      // A replay hold lasts for this visit only, so replays do not use up bikes after a reload.
      run: () => page.placeHold({ name: REPLAY_NAME, expectedVersion: page.getState().version, remember: false }),
    },
    {
      who: "saltline",
      text: (held) => (held.ok
        ? `Held: ${held.count} x ${held.bikeName} on ${held.date}, ${money(held.total)} at pickup. Your code is ${held.code}. ${held.policy}`
        : held.reason),
    },
  ];
}

/**
 * Play the replay into a list element, one step at a time.
 * `confirm(message, step)` may return a boolean or a promise of one; the page passes the
 * assistant's own confirmation dialog, tests and fallbacks can use window.confirm.
 */
export async function playReplay(list, { page = App.page, delay = 900, confirm = (message) => window.confirm(message) } = {}) {
  list.replaceChildren();
  let last = null;
  let stopAfterNext = false;
  for (const step of replaySteps(page)) {
    await new Promise((resolve) => setTimeout(resolve, delay));
    const item = document.createElement("li");
    const question = step.call && step.confirm ? step.confirm() : null;
    if (question !== null && !(await confirm(question, step))) {
      item.className = "replay-call";
      item.textContent = `you declined in the confirmation dialog: ${step.call} was not called, nothing was held.`;
      list.append(item);
      break;
    }
    if (step.call) {
      last = step.run();
      item.className = "replay-call";
      item.textContent = `calls ${step.call}(${JSON.stringify(step.args)}): ${last.ok ? "ok" : `refused, ${last.reason}`}`;
      // A refused call gets the assistant's one-line answer, then the replay ends.
      if (!last.ok) stopAfterNext = true;
    } else if (step.delegate) {
      item.className = "replay-call";
      item.textContent = `asks ${step.delegate}(${JSON.stringify(step.args)}), scripted reply from the shop's route data: ${step.text(last)}`;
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
    if (stopAfterNext && !step.call) break;
  }
}
