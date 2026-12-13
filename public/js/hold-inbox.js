// Optional: sends each real hold to the shop, so the owner sees it, not only the visitor's
// browser. Off by default (SHOP.holdInbox is null): holds stay in the visitor's browser.
// A static site has no server, so when the owner turns it on this posts to the host's form
// service on the shop's own site:
// - "netlify": Netlify Forms. The hidden form named "hold" in src/pages/index.astro tells
//   Netlify at deploy time which fields to keep; each hold then shows under the site's
//   Forms tab, and Netlify can email the owner for each one.
// - a URL: a form endpoint the owner controls that takes a urlencoded POST.
// If the post fails, the hold still stands.
import { SHOP } from "./shop-data.js";

/**
 * The fields the shop gets for one hold.
 *
 * :param hold: The page's placeHold result, with the visitor's name.
 * :return: The form fields, as strings.
 */
export function holdFields(hold) {
  return {
    "form-name": "hold",
    code: hold.code,
    name: hold.name,
    bikes: `${hold.count} x ${hold.bikeName}`,
    date: hold.date,
    length: hold.duration === "half" ? "half day" : "full day",
    total: `$${Number(hold.total).toFixed(2)} at pickup`,
  };
}

/**
 * Post one hold to the shop's form service, when the owner turned it on.
 *
 * :param hold: The page's placeHold result.
 * :param inbox: "netlify", a form endpoint URL, or null. Defaults to SHOP.holdInbox.
 * :return: A promise of true when the service accepted it, false otherwise. Never rejects.
 */
export async function sendHoldToShop(hold, inbox = SHOP.holdInbox) {
  if (!inbox || typeof fetch !== "function" || typeof location === "undefined") return false;
  try {
    const url = inbox === "netlify" ? new URL("/", location.href).href : new URL(inbox).href;
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
      body: new URLSearchParams(holdFields(hold)).toString(),
    });
    return response.ok;
  } catch {
    return false; // Offline, blocked or no form service: the hold still stands.
  }
}
