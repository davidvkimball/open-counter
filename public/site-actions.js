// Registers the shop's operations with the agent runtime.
// agent-manifest.json loads this module through "actions.module". Only the names in
// "actions.agentTools" become model tools, called website_<name>.
// Every action wraps a ShopPage method the page's own forms use. No rule lives here.
import { App, ShopPage } from "./js/shop.js";

const DATE = {
  type: "string",
  format: "date",
  description: "The rental date as YYYY-MM-DD. Work it out from today in website_get_shop_state.",
};

class SiteActions {
  static registerActions(actions) {
    actions.register({
      name: "get_shop_state",
      description: "Read the shop's hours, address, phone, coffee menu and prices, rental bikes and prices, riding routes, hold policy, what the shop does not offer, today's date, the hold form and its version, and the latest hold placed on this page. Call it before answering about any of these, and again in each turn that needs it: the visitor can also use the page.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.getState(),
    });

    actions.register({
      name: "check_availability",
      description: "Read how many of each rental bike are free on one date and what that many would cost for a half day and a full day. Refuses closed days, past dates and dates too far ahead, with the reason.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["date"],
        properties: {
          date: DATE,
          count: { type: "integer", minimum: 1, maximum: 6, description: "How many bikes the visitor needs. Defaults to 1." },
        },
      },
      execute: (args) => App.page.checkAvailability(args),
    });

    actions.register({
      name: "fill_hold_form",
      description: "Call it only when the visitor asks to hold or rent bikes. Put one bike type, a count, a date and a duration in the hold form on the page, replacing what was there. Returns the form, the price and the new version, or ok false with a reason. Does not place the hold.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["bike", "count", "date", "duration"],
        properties: {
          bike: { type: "string", enum: ShopPage.bikeIds(), description: "Bike id from website_get_shop_state." },
          count: { type: "integer", minimum: 1, maximum: 6, description: "How many bikes of this type." },
          date: DATE,
          duration: { type: "string", enum: ["half", "full"], description: "half: back within 4 hours. full: back by closing." },
        },
      },
      execute: (args) => App.page.fillHoldForm(args),
    });

    actions.register({
      name: "place_hold",
      description: "Place the hold that is in the hold form, under the visitor's first and last name. First fill the form with website_fill_hold_form and ask for the name. Use the version that website_fill_hold_form or website_get_shop_state returned in this turn. The browser asks the visitor to confirm. Returns the hold code, or ok false with a reason.",
      effect: "irreversible",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["name", "expectedVersion"],
        properties: {
          name: { type: "string", minLength: 2, maxLength: 80, description: "The first and last name the visitor gave." },
          expectedVersion: { type: "integer", minimum: 0, description: "The latest hold form version from this turn." },
        },
      },
      execute: (args) => App.page.placeHold(args),
    });

    actions.register({
      name: "look_up_hold",
      description: "Read one hold by its code (like SL-1234) and the last name on it: bikes, date, duration, total and status.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["code", "lastName"],
        properties: {
          code: { type: "string", minLength: 7, maxLength: 7, description: "The hold code." },
          lastName: { type: "string", minLength: 1, maxLength: 60, description: "The last name on the hold." },
        },
      },
      execute: (args) => App.page.lookUpHold(args),
    });
  }
}

export const registerActions = SiteActions.registerActions;
