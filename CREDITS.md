# Credits

Open Counter's own code is Apache-2.0 (see LICENSE). These pieces come from others.

| What | Where it is used | Source | License |
|---|---|---|---|
| Motion 15 (`animate` from `motion/mini`, and `stagger`), bundled with esbuild | `public/js/vendor/motion.js` and `peers/visitor-desk/public/js/vendor/motion.js`, driven by each site's `js/craft.js`: the hero and the rental board's split-flap counts, the printed hold stub, and the departure board's flaps | https://motion.dev (https://github.com/motiondivision/motion) | MIT |
| "Grainy Gradients" SVG noise technique by Jimmy Chion | The paper grain on the ticket, the hold stub and the cover (`--grain` in `src/styles/site.css`, `docs/cover.html`) | https://css-tricks.com/grainy-gradients/ | CSS-Tricks license: code and demos free to use, no attribution required (https://css-tricks.com/license/) |
| Lucide icons, inlined as SVG | Both sites | https://lucide.dev | ISC |
| Barlow and Barlow Condensed, self-hosted woff2 | Both sites, the hold window and the cover | https://fonts.google.com/specimen/Barlow (Jeremy Tribby) | SIL Open Font License 1.1 (`public/fonts/OFL-Barlow.txt`) |
