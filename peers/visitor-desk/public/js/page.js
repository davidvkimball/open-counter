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
