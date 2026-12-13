// Motion for the departure board, with Motion's animate (MIT, see CREDITS.md). Each move
// ends on the state the board already shows, so with reduced motion nothing here runs.
import { animate, stagger } from "./vendor/motion.js";

const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
const ease = [0.16, 1, 0.3, 1];
const flip = { transform: ["perspective(600px) rotateX(-90deg)", "perspective(600px) rotateX(0deg)"] };

if (!reduce.matches) {
  // On arrival the board's flaps turn over, column by column.
  for (const [i, id] of ["#from-gable li", "#from-seacrest li"].entries()) {
    animate(id, { ...flip, opacity: [0, 1] }, { duration: 0.34, delay: stagger(0.035, { startDelay: 0.1 + i * 0.12 }), ease });
  }
}

// When the next sailing moves on, its flap turns over to the yellow. page.js re-marks the
// board every minute, so only a change of tile counts.
const lit = new Map();
for (const ul of document.querySelectorAll(".times")) lit.set(ul, ul.querySelector(".next"));
new MutationObserver(() => {
  for (const [ul, was] of lit) {
    const now = ul.querySelector(".next");
    if (now && now !== was) {
      lit.set(ul, now);
      if (!reduce.matches) animate(now, flip, { duration: 0.4, ease });
    }
  }
}).observe(document.querySelector(".board"), { subtree: true, attributes: true, attributeFilter: ["class"] });
