// Shares the desk's public facts (ferry times, fares, events) with every agent site.
import { deskState } from "../js/desk.js";

export const registerActions = (actions) => {
  actions.register({
    name: "get_desk_info",
    description: "Read the Port Gable Visitor Desk's ferry times and fares, parking, restrooms, events and today's date. Changes nothing.",
    effect: "read",
    availability: "bridge",
    callerOrigins: ["*"],
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    execute: () => deskState(),
  });
};
