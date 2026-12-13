// Shares the shop's public reads with other agent sites that call its network.
// Each read runs in a hidden frame on this site's origin, with this site's own code.
// Nothing here can see a visitor's page, hold form or holds. The one shared write,
// hold_bikes, opens Saltline's own window (hold-window.js), where the visitor checks the
// hold and types their name; only the visitor desk may ask for it.
import { ShopPage } from "../js/shop.js";
import { HoldWindow } from "./hold-window.js";

class BridgeActions {
  /** Hours, prices, the menu and bike availability are public, so any site may read them. */
  static EVERY_SITE = ["*"];

  static registerActions(actions) {
    actions.register({
      name: "get_shop_state",
      description: "Read Saltline Cycles & Coffee's hours, address, phone, coffee menu and prices, rental bikes and prices, riding routes, hold policy, what the shop does not offer, and today's date. Changes nothing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: BridgeActions.readState,
    });
    actions.register({
      name: "check_availability",
      description: "Read how many of each rental bike are free on one date (YYYY-MM-DD) and what a count of them would cost for a half day and a full day. Changes nothing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["date"],
        properties: {
          date: { type: "string", format: "date", description: "The rental date as YYYY-MM-DD." },
          count: { type: "integer", minimum: 1, maximum: 6, description: "How many bikes. Defaults to 1." },
        },
      },
      execute: (args) => new ShopPage().checkAvailability(args),
    });
    actions.register(HoldWindow.definition());
  }

  static readState() {
    const state = new ShopPage().getState();
    delete state.holdForm;
    delete state.version;
    delete state.lastHold;
    state.page = new URL("../", import.meta.url).href;
    return state;
  }
}

export const registerActions = BridgeActions.registerActions;
