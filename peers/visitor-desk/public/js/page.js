// Fills the page from desk.js, the same data the assistant reads.
import { DESK, EVENTS } from "./desk.js";

const $ = (id) => document.getElementById(id);
const list = (id, items) => {
  const ul = $(id);
  for (const text of items) {
    const li = document.createElement("li");
    li.textContent = text;
    ul.append(li);
  }
};

$("ferry-route").textContent = `${DESK.ferry.route}, ${DESK.ferry.crossing} each way.`;
list("from-gable", DESK.ferry.departsPortGable);
list("from-seacrest", DESK.ferry.departsSeacrest);
$("ferry-fares").textContent = DESK.ferry.fares;
list("event-list", EVENTS.map((e) => `${e.name}: ${e.when}, ${e.where}.`));
$("parking").textContent = `Parking: ${DESK.parking}`;
$("restrooms").textContent = `Restrooms: ${DESK.restrooms}`;
$("contact").textContent = `${DESK.address}. ${DESK.hours}. Call ${DESK.phone}.`;
$("saltline-link").href = DESK.partners[0].page;

// The board lights the next sailing from each side, in Port Gable time.
function markNext() {
  const now = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Los_Angeles", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date());
  for (const id of ["from-gable", "from-seacrest"]) {
    const items = [...$(id).children];
    items.forEach((li) => li.classList.remove("next", "gone"));
    const next = items.find((li) => li.textContent >= now);
    for (const li of items) if (li.textContent < now) li.classList.add("gone");
    // After the last boat, the first sailing of the morning is the next one.
    if (next) next.classList.add("next");
    else if (items[0]) { items.forEach((li) => li.classList.remove("gone")); items[0].classList.add("next"); }
  }
}
markNext();
setInterval(markNext, 60_000);
