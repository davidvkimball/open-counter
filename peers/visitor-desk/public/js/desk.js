// The Port Gable Visitor Desk's public facts. Port Gable is a fictional town.
// The page and the agent's read action both use this file.

export const DESK = {
  name: "Port Gable Visitor Desk",
  address: "1 Ferry Landing Road, inside the terminal",
  phone: "(360) 555-0100",
  hours: "Every day, 08:00 to 17:00",
  ferry: {
    route: "Port Gable to Seacrest (fictional)",
    crossing: "35 minutes",
    departsPortGable: ["06:10", "07:45", "09:20", "11:00", "12:40", "14:20", "16:00", "17:40", "19:15"],
    departsSeacrest: ["06:55", "08:30", "10:10", "11:50", "13:30", "15:10", "16:50", "18:25", "20:00"],
    fares: "Walk-on $9.50 adult, $4.75 youth, under 6 free. Bikes ride free with a walk-on fare.",
  },
  parking: "Terminal lot $12 a day. Free street parking on Bluff Road after 18:00.",
  restrooms: "In the terminal and at Gable Point park.",
  partners: [
    {
      name: "Saltline Cycles & Coffee",
      what: "bike rentals and coffee at the ferry landing",
      page: "https://saltline-cycles.netlify.app/",
    },
  ],
  notOffered: ["ferry tickets (buy at the terminal booth)", "lodging bookings", "guided tours"],
};

export const EVENTS = [
  { name: "Saturday market", when: "Saturdays 09:00 to 14:00", where: "Gable Point park" },
  { name: "Lighted boat parade", when: "Second Saturday of December, 18:00", where: "The harbor" },
  { name: "Tide pool walk", when: "Sundays at low tide, free", where: "Gable Point beach" },
];

/** The desk's facts, as the assistant reads them. */
export function deskState() {
  return { desk: DESK, events: EVENTS, today: portGableDate(new Date()) };
}

/**
 * Today's date in Port Gable (Pacific time), wherever the visitor is, so the desk and
 * Saltline (which also uses Pacific time) agree on what "this Saturday" means.
 */
export function portGableDate(date) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

