// The shop's own rules: availability, prices, the hold form and holds.
// The page's buttons and the assistant's actions call these same methods, so both
// follow one set of rules. Every method returns plain JSON data. A refusal is
// {ok: false, reason, field} and changes nothing.
import { SHOP, MENU, FLEET, ROUTES, DURATIONS, BOOK_AHEAD_DAYS, MAX_PER_HOLD } from "./shop-data.js";
import { sendHoldToShop } from "./hold-inbox.js";

export class ShopPage {
  static HOLDS_KEY = "saltline:holds";

  /**
   * :param today: Optional "YYYY-MM-DD" for tests. Defaults to today in the shop's time
   *     zone (Port Gable is on Pacific time), wherever the visitor is.
   * :param hour: Optional shop-time hour for tests. Defaults to now, or 8 when today is given.
   * :param storage: Optional Storage (localStorage) that keeps this visitor's own holds
   *     across reloads, so "find my hold" still works. A demo site has no server.
   * :param sendHold: Optional function that sends each remembered hold to the shop
   *     (hold-inbox.js, off unless the owner sets SHOP.holdInbox). Tests leave it out.
   */
  constructor(today, hour, storage, sendHold) {
    const now = ShopPage.shopClock(new Date());
    this.today = today || now.date;
    this.hour = hour ?? (today ? 8 : now.hour);
    this.version = 0;
    this.form = { bike: "", count: 1, date: "", duration: "full" };
    this.holds = [];
    this.lastHold = null;
    this.listeners = new Set();
    this.storage = storage || null;
    this.sendHold = sendHold || null;
    this.seed();
    this.loadOwnHolds();
  }

  /** Saved holds that pass the same rules as a new hold; anything else is ignored. */
  readSavedHolds() {
    try {
      const saved = JSON.parse(this.storage?.getItem(ShopPage.HOLDS_KEY) || "[]");
      if (!Array.isArray(saved)) return [];
      const last = ShopPage.addDays(this.today, BOOK_AHEAD_DAYS);
      return saved
        .filter((h) => h && typeof h === "object"
          && typeof h.code === "string" && /^SL-\d{4}$/.test(h.code)
          && typeof h.lastName === "string" && h.lastName.length > 0 && h.lastName.length <= 60
          && FLEET.some((item) => item.id === h.bike) && DURATIONS.includes(h.duration)
          && Number.isInteger(h.count) && h.count >= 1 && h.count <= MAX_PER_HOLD
          && typeof h.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(h.date) && h.date >= this.today && h.date <= last
          && h.status === "held")
        .map((h) => ({ code: h.code, lastName: h.lastName, bike: h.bike, count: h.count, date: h.date, duration: h.duration, status: "held", own: true }));
    } catch {
      return []; // Blocked or corrupt storage: start without saved holds.
    }
  }

  /** This visitor's holds from storage (skipping past ones), so "find my hold" works after a reload. */
  loadOwnHolds() {
    for (const hold of this.readSavedHolds()) {
      if (!this.holds.some((h) => h.code === hold.code)) this.holds.push(hold);
    }
  }

  /** Save this visitor's holds, merged with any another tab saved meanwhile. */
  saveOwnHolds() {
    try {
      const merged = new Map(this.readSavedHolds().map((h) => [h.code, h]));
      for (const h of this.holds) if (h.own) merged.set(h.code, h);
      this.storage?.setItem(ShopPage.HOLDS_KEY, JSON.stringify([...merged.values()].map(({ own, ...hold }) => hold)));
    } catch {
      // Storage full or blocked: the hold still exists for this visit.
    }
  }

  /** Today's date and hour in the shop's time zone. */
  static shopClock(date) {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" })
        .formatToParts(date)
        .map((part) => [part.type, part.value]),
    );
    return { date: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) };
  }

  /** Format a Date as YYYY-MM-DD in local time. */
  static localDate(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  /** Add days to a YYYY-MM-DD date. */
  static addDays(day, days) {
    const [y, m, d] = day.split("-").map(Number);
    return ShopPage.localDate(new Date(y, m - 1, d + days));
  }

  /** Whole days from a to b. */
  static daysBetween(a, b) {
    const [ay, am, ad] = a.split("-").map(Number);
    const [by, bm, bd] = b.split("-").map(Number);
    return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86400000);
  }

  /** Weekday index (0 Sunday) of a YYYY-MM-DD date. */
  static weekday(day) {
    const [y, m, d] = day.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  }

  /** Other customers' holds, so the calendar is not empty. Names are not shown. */
  seed() {
    const plan = [
      [1, "cruiser", 3, "full"],
      [1, "ebike", 2, "half"],
      [3, "tandem", 2, "full"],
      [5, "ebike", 4, "full"],
      [6, "cruiser", 6, "full"],
      [6, "kids", 2, "half"],
    ];
    plan.forEach(([offset, bike, count, duration], index) => {
      this.holds.push({
        code: `SL-${String(4100 + index * 37)}`,
        lastName: "Seeded",
        bike,
        count,
        date: ShopPage.addDays(this.today, offset),
        duration,
        status: "held",
      });
    });
    // One hold a visitor can look up: code SL-2718, last name Rivera.
    this.holds.push({ code: "SL-2718", lastName: "Rivera", bike: "tandem", count: 1, date: ShopPage.addDays(this.today, 2), duration: "half", status: "held" });
  }

  onChange(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  changed() {
    this.version += 1;
    for (const listener of this.listeners) {
      listener(this.getState());
    }
  }

  /** The shop facts and the page's current state, as the assistant reads it. */
  getState() {
    return {
      shop: SHOP,
      menu: MENU,
      fleet: FLEET.map(({ id, name, count, halfDay, fullDay, minAge, note }) => ({ id, name, fleetSize: count, halfDayPrice: halfDay, fullDayPrice: fullDay, minAge, note })),
      routes: ROUTES,
      currency: "USD",
      today: this.today,
      todayWeekday: SHOP.hours[ShopPage.weekday(this.today)].day,
      bookAheadDays: BOOK_AHEAD_DAYS,
      maxBikesPerHold: MAX_PER_HOLD,
      holdForm: { ...this.form },
      version: this.version,
      lastHold: this.lastHold ? { ...this.lastHold } : null,
    };
  }

  /** IDs of every bike type, for action schemas. */
  static bikeIds() {
    return FLEET.map((bike) => bike.id);
  }

  /** Check a date the shop can rent on. Returns a refusal or null. */
  dateRefusal(date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date || "") || ShopPage.addDays(date, 0) !== date) {
      return { ok: false, field: "date", reason: "Give a real date as YYYY-MM-DD." };
    }
    const ahead = ShopPage.daysBetween(this.today, date);
    if (ahead < 0) {
      return { ok: false, field: "date", reason: `That date has passed. Today is ${this.today}.` };
    }
    if (ahead === 0 && this.hour >= 11) {
      return { ok: false, field: "date", reason: "Rentals start by 11:00, so today is too late for a hold. Pick another day." };
    }
    if (ahead > BOOK_AHEAD_DAYS) {
      return { ok: false, field: "date", reason: `Holds open ${BOOK_AHEAD_DAYS} days ahead, so the latest date is ${ShopPage.addDays(this.today, BOOK_AHEAD_DAYS)}.` };
    }
    const hours = SHOP.hours[ShopPage.weekday(date)];
    if (!hours.open) {
      return { ok: false, field: "date", reason: `The shop is closed on ${hours.day}s.` };
    }
    return null;
  }

  /** Bikes of one type still free on a date. */
  freeCount(bikeId, date) {
    const bike = FLEET.find((item) => item.id === bikeId);
    const held = this.holds
      .filter((hold) => hold.status === "held" && hold.bike === bikeId && hold.date === date)
      .reduce((sum, hold) => sum + hold.count, 0);
    return Math.max(0, bike.count - held);
  }

  /** What each bike type has free on a date, and what count of each would cost. */
  checkAvailability({ date, count = 1 } = {}) {
    const refusal = this.dateRefusal(date);
    if (refusal) return refusal;
    if (!Number.isInteger(count) || count < 1 || count > MAX_PER_HOLD) {
      return { ok: false, field: "count", reason: `Choose 1 to ${MAX_PER_HOLD} bikes.` };
    }
    const hours = SHOP.hours[ShopPage.weekday(date)];
    return {
      ok: true,
      date,
      weekday: hours.day,
      hours: `${hours.open} to ${hours.close}`,
      count,
      bikes: FLEET.map((bike) => {
        const free = this.freeCount(bike.id, date);
        return {
          id: bike.id,
          name: bike.name,
          free,
          enough: free >= count,
          halfDayTotal: bike.halfDay * count,
          fullDayTotal: bike.fullDay * count,
        };
      }),
    };
  }

  /** The price of one hold, or a refusal. */
  quote({ bike, count, date, duration }) {
    const item = FLEET.find((entry) => entry.id === bike);
    if (!item) return { ok: false, field: "bike", reason: `Choose one of: ${ShopPage.bikeIds().join(", ")}.` };
    if (!DURATIONS.includes(duration)) return { ok: false, field: "duration", reason: "Choose a half day or a full day." };
    if (!Number.isInteger(count) || count < 1 || count > MAX_PER_HOLD) {
      return { ok: false, field: "count", reason: `Choose 1 to ${MAX_PER_HOLD} bikes.` };
    }
    const refusal = this.dateRefusal(date);
    if (refusal) return refusal;
    const free = this.freeCount(bike, date);
    if (free < count) {
      return { ok: false, field: "count", reason: free === 0 ? `No ${item.name.toLowerCase()}s are free on ${date}.` : `Only ${free} ${item.name.toLowerCase()}${free === 1 ? " is" : "s are"} free on ${date}.` };
    }
    const each = duration === "half" ? item.halfDay : item.fullDay;
    return { ok: true, bike, bikeName: item.name, count, date, duration, each, total: each * count, currency: "USD", payment: SHOP.payment };
  }

  /** Put a rental in the visible hold form. Undoable: the visitor can change the form. */
  fillHoldForm({ bike, count, date, duration }) {
    const quote = this.quote({ bike, count, date, duration });
    if (!quote.ok) return quote;
    this.form = { bike, count, date, duration };
    this.changed();
    return { ok: true, holdForm: { ...this.form }, quote, version: this.version };
  }

  /** Read-only check run before placing a hold, also used by the confirmation dialog. */
  checkHold({ name, expectedVersion }) {
    if (expectedVersion !== undefined && expectedVersion !== this.version) {
      return { ok: false, field: "expectedVersion", reason: "The hold form changed. Read it again before placing the hold." };
    }
    const cleanName = String(name || "").trim();
    if (cleanName.length < 2 || !/\s/.test(cleanName)) {
      return { ok: false, field: "name", reason: "Give a first and last name for the hold." };
    }
    const quote = this.quote(this.form);
    if (!quote.ok) return quote;
    return { ok: true, name: cleanName, quote };
  }

  /** Place the hold in the form. Irreversible from the page: only the shop can cancel.
   *  remember: false keeps it for this visit only (the no-key replay uses that, so playing
   *  the replay does not use up bikes after a reload). */
  placeHold({ name, expectedVersion, remember = true }) {
    const check = this.checkHold({ name, expectedVersion });
    if (!check.ok) return check;
    const lastName = check.name.split(/\s+/).pop();
    let code;
    do {
      code = `SL-${Math.floor(1000 + Math.random() * 9000)}`;
    } while (this.holds.some((hold) => hold.code === code));
    const hold = { code, lastName, bike: this.form.bike, count: this.form.count, date: this.form.date, duration: this.form.duration, status: "held", own: remember };
    this.holds.push(hold);
    if (remember) this.saveOwnHolds();
    this.lastHold = { code, name: check.name, ...check.quote, policy: SHOP.holdPolicy };
    // A real hold can also go to the shop; a replay's demo hold (remember: false) never does.
    if (remember && this.sendHold) this.sendHold({ ...this.lastHold });
    this.form = { bike: "", count: 1, date: "", duration: "full" };
    this.changed();
    return { ok: true, ...this.lastHold };
  }

  /** Look up a hold by code and last name. */
  lookUpHold({ code, lastName }) {
    const hold = this.holds.find((item) => item.code.toUpperCase() === String(code || "").trim().toUpperCase());
    if (!hold || hold.lastName.toLowerCase() !== String(lastName || "").trim().toLowerCase()) {
      return { ok: false, field: "code", reason: "No hold matches that code and last name." };
    }
    const item = FLEET.find((entry) => entry.id === hold.bike);
    const each = hold.duration === "half" ? item.halfDay : item.fullDay;
    return { ok: true, code: hold.code, bikeName: item.name, count: hold.count, date: hold.date, duration: hold.duration, total: each * hold.count, status: hold.status, policy: SHOP.holdPolicy };
  }
}

/** The one page object the page script, the actions and the assistant mount share. */
function browserStorage() {
  try {
    return globalThis.localStorage || null;
  } catch {
    return null; // Sandboxed or private pages can refuse storage.
  }
}

export const App = {
  page: new ShopPage(undefined, undefined, browserStorage(), sendHoldToShop),
};
