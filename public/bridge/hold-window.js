// Lets a partner site's assistant hold bikes at Saltline, the one write Saltline shares.
// Made from the runtime's templates/bridge/write-window.js. bridge-actions.js registers it.
//
// A partner's assistant never places the hold itself. Its call opens this window on
// Saltline's own site, where the visitor sees the bikes, the date and the price, types their
// own name and clicks "Hold these bikes". The partner gets back only the hold code and what
// was held, never the name. The window is a top-level page on Saltline's origin, so the hold
// is saved in the same browser storage as Saltline's page: the visitor finds it there later.
import { ShopPage } from "../js/shop.js";
import { SHOP } from "../js/shop-data.js";
import { sendHoldToShop } from "../js/hold-inbox.js";

const money = (value) => `$${Number(value).toFixed(2)}`;

export class HoldWindow {
  /**
   * The sites allowed to ask for a hold, as exact origins with the port. Never "*".
   * scripts/set-partner-origin.mjs rewrites it with the desk's hosted origin.
   */
  static CALLERS = [
    "https://port-gable-desk.netlify.app",
  ];

  static SITE_NAME = "Saltline Cycles & Coffee";

  static CONFIRM_LABEL = "Hold these bikes";

  /**
   * Describe the shared write.
   *
   * :return: The action definition, without execute (added by definition()).
   */
  static schema() {
    return {
      name: "hold_bikes",
      description: "Hold rental bikes at Saltline Cycles & Coffee for one date, in one call. Call check_availability first. A window opens on Saltline's own site, where the visitor checks the bikes, date and price and types their own name, so never ask for their name or contact details. It returns once the visitor has confirmed or cancelled there: with ok true the hold is placed, and it returns the hold code, what was held, the total paid at pickup and the hold policy. Or ok false with Saltline's reason, such as the visitor cancelling or the bikes no longer being free.",
      effect: "irreversible",
      availability: "bridge",
      callerOrigins: HoldWindow.CALLERS,
      confirmsInWindow: true,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["bike", "count", "date", "duration"],
        properties: {
          bike: { type: "string", enum: ShopPage.bikeIds(), description: "Bike id from check_availability." },
          count: { type: "integer", minimum: 1, maximum: 6, description: "How many bikes of this type." },
          date: { type: "string", format: "date", description: "The rental date as YYYY-MM-DD." },
          duration: { type: "string", enum: ["half", "full"], description: "half: back within 4 hours. full: back by closing." },
        },
      },
    };
  }

  static definition() {
    return { ...HoldWindow.schema(), execute: HoldWindow.start };
  }

  /** The shop as this browser sees it on Saltline's own page, with the visitor's saved holds. */
  static freshPage() {
    let storage = null;
    try {
      storage = globalThis.localStorage || null;
    } catch {
      storage = null; // Blocked storage: the hold still works for this window.
    }
    // Like the page's own hold form, it sends the hold to the shop when the owner turned that on.
    return new ShopPage(undefined, undefined, storage, sendHoldToShop);
  }

  /**
   * Check the request with the shop's own rules, the ones the page's hold form uses.
   *
   * :param args: The validated request.
   * :param page: A ShopPage.
   * :return: The quote, or a refusal with Saltline's reason.
   */
  static check(args, page) {
    return page.quote(args);
  }

  /**
   * Place the hold with the page's own methods and describe it for the calling assistant.
   *
   * :param args: The request.
   * :param name: The name the visitor typed in this window.
   * :param page: A ShopPage.
   * :return: The result without the visitor's name, or a refusal.
   */
  static place(args, name, page) {
    const filled = page.fillHoldForm(args);
    if (!filled.ok) return filled;
    const held = page.placeHold({ name, expectedVersion: filled.version });
    if (!held.ok) return held;
    return HoldWindow.result(held);
  }

  /**
   * What the partner's assistant gets back: the code and what was held, never the name.
   *
   * :param held: The page's placeHold result.
   * :return: The result for the caller.
   */
  static result(held) {
    return {
      ok: true,
      code: held.code,
      bike: held.bike,
      bikeName: held.bikeName,
      count: held.count,
      date: held.date,
      duration: held.duration,
      total: held.total,
      currency: held.currency,
      payment: held.payment,
      policy: held.policy,
      lookUp: "The visitor can find this hold on Saltline's page with the code and their last name.",
      note: "Placed. The visitor checked it and typed their name in Saltline's window, which has closed.",
    };
  }

  /** The lines the visitor confirms, the same facts the page's hold dialog shows. */
  static summaryLines(quote) {
    const day = SHOP.hours[ShopPage.weekday(quote.date)].day;
    const length = quote.duration === "half" ? "half day (back within 4 hours)" : "full day (back by closing)";
    return [
      ["Bikes", `${quote.count} x ${quote.bikeName}`],
      ["Date", `${day} ${quote.date}, pick up by 11:00`],
      ["Length", length],
      ["Total", `${money(quote.total)}, ${quote.count} x ${money(quote.each)}, paid at pickup`],
    ];
  }

  /**
   * Check the request, then ask the visitor in this window.
   *
   * :param args: The validated request.
   * :param context: The bridge's call details, with the calling site's origin.
   * :return: A refusal now, or a promise of the result or the visitor's cancel.
   */
  static start(args, context) {
    const quote = HoldWindow.check(args, HoldWindow.freshPage());
    if (!quote.ok) {
      // Say why in the window too, so it never opens blank before it closes.
      HoldWindow.showRefusal(quote.reason, HoldWindow.hostOf(context?.callerOrigin));
      return quote;
    }
    const state = { request: args, quote, caller: HoldWindow.hostOf(context?.callerOrigin), done: false };
    return new Promise((resolve) => HoldWindow.show(state, resolve));
  }

  static show(state, resolve) {
    state.resolve = resolve;
    document.title = `Hold bikes · ${HoldWindow.SITE_NAME}`;
    HoldWindow.addStyles();
    const header = HoldWindow.el("header", "");
    const brand = HoldWindow.el("p", HoldWindow.SITE_NAME, "brand");
    header.append(brand, HoldWindow.el("p", SHOP.address, "where"));
    const box = HoldWindow.el("main", "");
    const intro = HoldWindow.el("section", "", "intro");
    intro.append(
      HoldWindow.el("h1", "Hold these bikes?"),
      HoldWindow.el("p", `The assistant on ${state.caller} asked Saltline to hold bikes for you. Type your name here, not in the chat. When you confirm, the chat gets the hold code and what was held, not your name.`),
    );
    const card = HoldWindow.el("dl", "", "summary");
    card.setAttribute("aria-label", "What you are holding");
    for (const [label, value] of HoldWindow.summaryLines(state.quote)) {
      card.append(HoldWindow.el("dt", label), HoldWindow.el("dd", value));
    }
    box.append(intro, card, HoldWindow.form(state, box), HoldWindow.el("p", `${SHOP.payment} ${SHOP.holdPolicy}`, "policy"));
    document.body.append(header, box);
    state.input.focus();
  }

  static form(state, box) {
    const form = HoldWindow.el("form", "");
    form.noValidate = true;
    const label = HoldWindow.el("label", "First and last name");
    label.htmlFor = "hold-name";
    const input = document.createElement("input");
    input.id = "hold-name";
    input.name = "name";
    input.autocomplete = "name";
    input.maxLength = 80;
    input.required = true;
    // Always in the page and only its text changes, so screen readers announce each error.
    const error = HoldWindow.el("p", "", "error");
    error.id = "hold-name-error";
    error.setAttribute("role", "alert");
    input.setAttribute("aria-describedby", error.id);
    const confirm = HoldWindow.el("button", HoldWindow.CONFIRM_LABEL);
    confirm.type = "submit";
    const cancel = HoldWindow.el("button", "Cancel", "ghost");
    cancel.type = "button";
    const actions = HoldWindow.el("p", "", "actions");
    actions.append(confirm, cancel);
    form.append(label, input, error, actions);
    state.input = input;
    state.error = error;
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      HoldWindow.submit(state, box);
    });
    cancel.addEventListener("click", () => HoldWindow.cancel(state, box));
    return form;
  }

  static submit(state, box) {
    if (state.done) return;
    const name = state.input.value.trim();
    // A fresh page, so holds made in another tab since this window opened count too.
    const result = HoldWindow.place(state.request, name, HoldWindow.freshPage());
    if (!result.ok) {
      if (result.field !== "name") {
        // The bikes or the date no longer work, such as bikes held in another tab meanwhile.
        state.done = true;
        box.replaceChildren(HoldWindow.refusal(result.reason, state.caller));
        box.firstChild.focus();
        state.resolve({ ok: false, reason: result.reason });
        HoldWindow.closeSoon();
        return;
      }
      // Cleared first, so the same message given twice is announced again.
      state.error.textContent = "";
      setTimeout(() => { state.error.textContent = result.reason; }, 60);
      state.input.setAttribute("aria-invalid", "true");
      state.input.focus();
      return;
    }
    state.done = true;
    const done = HoldWindow.el("section", "", "done");
    done.tabIndex = -1;
    done.append(
      HoldWindow.el("h1", `Held: ${result.code}`),
      HoldWindow.el("p", `${result.count} x ${result.bikeName}, ${result.date}, ${result.duration === "half" ? "half day" : "full day"}. ${money(result.total)} at pickup.`),
      HoldWindow.el("p", `Find it on Saltline's page with code ${result.code} and your last name. The chat on ${state.caller} has the code too. This window closes in a moment.`),
    );
    box.replaceChildren(done);
    done.focus();
    state.resolve(result);
    HoldWindow.closeSoon();
  }

  static cancel(state, box) {
    if (state.done) return;
    state.done = true;
    const note = HoldWindow.el("section", "", "done");
    note.tabIndex = -1;
    note.append(
      HoldWindow.el("h1", "Nothing was held"),
      HoldWindow.el("p", `This window closes now, and the chat on ${state.caller} carries on.`),
    );
    box.replaceChildren(note);
    note.focus();
    state.resolve({ ok: false, reason: "The visitor cancelled in Saltline's window. Nothing was held." });
    HoldWindow.closeSoon();
  }

  /** "Nothing was held", with Saltline's reason. */
  static refusal(reason, caller) {
    const note = HoldWindow.el("section", "", "done");
    note.tabIndex = -1;
    note.append(
      HoldWindow.el("h1", "Nothing was held"),
      HoldWindow.el("p", `Saltline says: ${reason}`),
      HoldWindow.el("p", `The chat on ${caller} has the reason too. This window closes in a moment.`),
    );
    return note;
  }

  /** A refusal before any form: the whole window says why. */
  static showRefusal(reason, caller) {
    if (typeof document === "undefined") return; // tests call start() without a page
    document.title = `Hold bikes · ${HoldWindow.SITE_NAME}`;
    HoldWindow.addStyles();
    const header = HoldWindow.el("header", "");
    header.append(HoldWindow.el("p", HoldWindow.SITE_NAME, "brand"), HoldWindow.el("p", SHOP.address, "where"));
    const box = HoldWindow.el("main", "");
    box.append(HoldWindow.refusal(reason, caller));
    document.body.append(header, box);
    box.firstChild.focus();
    HoldWindow.closeSoon();
  }

  /** The caller closes the window once it has the answer; this is the fallback. */
  static closeSoon() {
    setTimeout(() => globalThis.close?.(), 2500);
  }

  static hostOf(origin) {
    try {
      return new URL(origin).host;
    } catch {
      return "another site";
    }
  }

  static el(tag, text, className = "") {
    const element = document.createElement(tag);
    element.textContent = text;
    if (className) element.className = className;
    return element;
  }

  static addStyles() {
    const style = document.createElement("style");
    style.textContent = `
      @font-face { font-family: "Barlow Condensed"; src: url("/fonts/barlow-condensed-latin-700-normal.woff2") format("woff2"); font-weight: 700; font-display: swap; }
      @font-face { font-family: "Barlow"; src: url("/fonts/barlow-latin-400-normal.woff2") format("woff2"); font-weight: 400; font-display: swap; }
      @font-face { font-family: "Barlow"; src: url("/fonts/barlow-latin-600-normal.woff2") format("woff2"); font-weight: 600; font-display: swap; }
      :root { --ink: #0d2a20; --sea: #eef3f0; --green: #0b5d43; --green-deep: #073f2e; --ticket: #ffd84d; --ticket-edge: #e8bd1c; --ticket-ink: #2b2208; --muted: #4b6158; --line: #9fb5aa; }
      * { box-sizing: border-box; }
      body { margin: 0; background: var(--sea); color: var(--ink); font: 16px/1.5 "Barlow", "Segoe UI", sans-serif; }
      header { background: var(--green-deep); color: #fbfdfc; padding: 14px 24px; display: flex; flex-wrap: wrap; gap: 4px 16px; align-items: baseline; justify-content: space-between; }
      header p { margin: 0; }
      .brand { font: 700 1.3rem/1 "Barlow Condensed", sans-serif; text-transform: uppercase; letter-spacing: 0.06em; }
      .where { font-size: 0.875rem; color: #cfe6dc; }
      main { max-width: 560px; margin: 0 auto; padding: 24px; }
      h1 { font: 700 2.2rem/0.95 "Barlow Condensed", sans-serif; text-transform: uppercase; margin: 0 0 8px; }
      .intro p { margin: 0 0 20px; color: var(--muted); }
      .summary { display: grid; grid-template-columns: max-content 1fr; gap: 8px 20px; align-items: baseline; margin: 0 0 24px; padding: 16px 20px 16px 32px; background: var(--ticket); color: var(--ticket-ink); border-radius: 6px; position: relative; }
      .summary::before { content: ""; position: absolute; left: 14px; top: 12px; bottom: 12px; border-left: 2px dashed rgb(43 34 8 / 0.35); }
      .summary dt { font: 700 0.9rem "Barlow Condensed", sans-serif; text-transform: uppercase; letter-spacing: 0.06em; }
      .summary dd { margin: 0; font-weight: 600; }
      label { display: block; font-weight: 600; margin-bottom: 6px; }
      input { width: 100%; font: inherit; height: 48px; padding: 0 12px; border: 1px solid var(--line); border-radius: 6px; background: #fbfdfc; color: var(--ink); }
      input:focus-visible, button:focus-visible, .done:focus-visible { outline: 3px solid var(--ticket-edge); outline-offset: 2px; }
      input[aria-invalid="true"] { border-color: #b3261e; }
      .error { color: #b3261e; margin: 6px 0 0; min-height: 1.5em; }
      .actions { display: flex; flex-wrap: wrap; gap: 12px; margin: 12px 0 24px; }
      button { font: inherit; font-weight: 600; min-height: 48px; padding: 0 22px; border: 2px solid var(--ticket); border-radius: 6px; background: var(--ticket); color: var(--ticket-ink); cursor: pointer; transition: background-color 160ms; }
      button:hover { background: var(--ticket-edge); border-color: var(--ticket-edge); }
      button.ghost { background: transparent; color: var(--green); border-color: var(--green); }
      button.ghost:hover { background: var(--green); color: #fbfdfc; }
      .policy { font-size: 0.875rem; color: var(--muted); margin: 0; }
      .done { padding: 8px 0; }
      .done:focus { outline: none; }
      @media (prefers-reduced-motion: reduce) { button { transition: none; } }
      @media (max-width: 420px) { main { padding: 18px; } h1 { font-size: 1.8rem; } .summary { grid-template-columns: 1fr; gap: 2px; } .summary dd { margin-bottom: 8px; } }
    `;
    document.head.append(style);
  }
}
