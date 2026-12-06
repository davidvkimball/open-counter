// Registers the visitor desk's one read with the agent runtime.
import { deskState } from "./js/desk.js";

export const registerActions = (actions) => {
  actions.register({
    name: "get_desk_info",
    description: "Read the visitor desk's ferry times and fares, parking, restrooms, events, partner businesses with their page links, what the desk does not offer, and today's date. Call it before answering about any of these.",
    effect: "read",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    execute: () => deskState(),
  });
};
