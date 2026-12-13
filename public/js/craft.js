// Motion for the claim ticket, with Motion's animate (MIT, see CREDITS.md). Each move ends
// on the same state the page already shows, so with reduced motion nothing here runs and
// the page is complete as it is.
import { animate, stagger } from "./vendor/motion.js";

const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
const ease = [0.16, 1, 0.3, 1];
const $ = (sel) => document.querySelector(sel);

/** The rental board's counts roll over like a split-flap sign. */
function rollCounts(delay = 0) {
  const counts = document.querySelectorAll("#today-bikes b");
  if (!counts.length) return;
  animate(counts, { transform: ["perspective(300px) rotateX(-90deg)", "perspective(300px) rotateX(0deg)"], opacity: [0, 1] },
    { duration: 0.32, delay: stagger(0.06, { startDelay: delay }), ease });
}

/** Opening: the headline sets, then the ticket comes up out of the counter slot. */
function entrance() {
  animate(".hero h1", { opacity: [0, 1], transform: ["translateY(20px)", "none"] }, { duration: 0.45, ease });
  animate(".hero .where, .hero .actions", { opacity: [0, 1], transform: ["translateY(10px)", "none"] },
    { duration: 0.35, delay: stagger(0.08, { startDelay: 0.12 }), ease });
  const ticket = $("#today");
  const dispense = () => {
    animate(ticket, { opacity: [0, 1], transform: ["translateY(28px) rotate(-1.2deg)", "none"] }, { duration: 0.5, delay: 0.18, ease });
    rollCounts(0.45);
  };
  if (!ticket.hidden) dispense();
  else new MutationObserver((_, obs) => { if (!ticket.hidden) { obs.disconnect(); dispense(); } }).observe(ticket, { attributes: true, attributeFilter: ["hidden"] });
}

/** A placed hold prints its stub: the stub tears down from the form, the code flips in. */
function watchStub() {
  const stub = $("#hold-result");
  let last = "";
  new MutationObserver(() => {
    const code = stub.querySelector(".stub-code");
    if (!code || code.textContent === last || reduce.matches) { last = code?.textContent || ""; return; }
    last = code.textContent;
    animate(stub, { clipPath: ["inset(0 0 100% 0)", "inset(0 0 0% 0)"], transform: ["translateY(-8px)", "none"] }, { duration: 0.42, ease });
    animate(code, { transform: ["perspective(400px) rotateX(-90deg)", "perspective(400px) rotateX(0deg)"] }, { duration: 0.36, delay: 0.22, ease });
  }).observe(stub, { childList: true });
}

if (!reduce.matches) entrance();
watchStub();
