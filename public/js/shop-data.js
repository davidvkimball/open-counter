// The shop's public facts. The page, the agent actions and the Astro templates all read
// this one file, so the assistant can never disagree with the page.
// Saltline Cycles & Coffee is a fictional shop in a fictional town.

export const SHOP = {
  name: "Saltline Cycles & Coffee",
  town: "Port Gable, Washington (a fictional town)",
  address: "14 Ferry Landing Road, Port Gable",
  phone: "(360) 555-0142",
  email: "hello@saltline.example",
  // Optional (public/js/hold-inbox.js): where each real hold is sent so the owner sees it.
  // null keeps holds in the visitor's browser only; "netlify" uses Netlify Forms on this
  // site; or a form endpoint URL the owner controls.
  holdInbox: null,
  // The partner site the assistant asks about ferries (set by scripts/set-partner-origin.mjs).
  partners: [{ name: "Port Gable Visitor Desk", page: "https://port-gable-desk.netlify.app/", asks: "ferry times and fares" }],
  // 0 is Sunday. null means closed all day.
  hours: [
    { day: "Sunday", open: "08:00", close: "16:00" },
    { day: "Monday", open: "07:00", close: "17:00" },
    { day: "Tuesday", open: null, close: null },
    { day: "Wednesday", open: "07:00", close: "17:00" },
    { day: "Thursday", open: "07:00", close: "17:00" },
    { day: "Friday", open: "07:00", close: "18:00" },
    { day: "Saturday", open: "08:00", close: "18:00" },
  ],
  pickup: "Rentals start at the counter between opening and 11:00. Half-day rentals return within 4 hours; full-day rentals return by closing time.",
  payment: "Pay at pickup by card or cash. A hold costs nothing and needs no card.",
  holdPolicy: "Holds are kept until 11:00 on the rental day. Cancel any time before that at no charge by calling the shop.",
  notOffered: [
    "coffee orders ahead (order at the counter)",
    "bike repairs or tune-ups",
    "delivery of bikes",
    "multi-day rentals",
    "guided tours",
    "gift cards online",
  ],
};

export const MENU = [
  { id: "drip", name: "Drip coffee", price: 3.0, note: "Ferry Landing house roast" },
  { id: "latte", name: "Latte", price: 5.0, note: "Oat milk at no charge" },
  { id: "mocha", name: "Sea salt mocha", price: 5.75, note: "The local favorite" },
  { id: "chai", name: "Chai", price: 4.75, note: "Made in house" },
  { id: "cocoa", name: "Hot cocoa", price: 3.5, note: "Kid size $2.50" },
  { id: "scone", name: "Blackberry scone", price: 4.0, note: "Baked each morning" },
  { id: "bar", name: "Trail bar", price: 3.25, note: "Gluten-free, nut-free" },
];

export const FLEET = [
  {
    id: "cruiser",
    name: "Beach cruiser",
    count: 8,
    halfDay: 22,
    fullDay: 35,
    minAge: 12,
    note: "Upright, three speeds, basket. Easiest for the flat waterfront loop.",
  },
  {
    id: "ebike",
    name: "Electric bike",
    count: 4,
    halfDay: 45,
    fullDay: 70,
    minAge: 18,
    note: "Pedal assist to 20 mph. Best for the Bluff Road climb. Riders 18 and over with ID.",
  },
  {
    id: "kids",
    name: "Kids bike (20 inch)",
    count: 3,
    halfDay: 12,
    fullDay: 18,
    minAge: 6,
    note: "For riders about 6 to 10. Helmet included, as with every rental.",
  },
  {
    id: "tandem",
    name: "Tandem",
    count: 2,
    halfDay: 38,
    fullDay: 60,
    minAge: 10,
    note: "Two riders. The rear rider must be 10 or older.",
  },
];

export const ROUTES = [
  { name: "Waterfront loop", miles: 6, climb: "flat", note: "Ferry dock to Gable Point and back on the promenade." },
  { name: "Bluff Road", miles: 14, climb: "one long hill", note: "Views of the sound from the top. E-bike recommended." },
  { name: "Orchard lanes", miles: 22, climb: "rolling", note: "Quiet farm roads. Bring water: no shops after mile 4." },
];

export const DURATIONS = ["half", "full"];
export const BOOK_AHEAD_DAYS = 60;
export const MAX_PER_HOLD = 6;
