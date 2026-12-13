// The vendored runtime labels a few controls with emoji and symbol characters (a gear on
// settings, a compass and a building on the agent cards). This site uses Lucide line icons
// and no emoji, so swap each one for the matching icon, or drop it from plain text.
// Runs only in a real browser, after the runtime has mounted.
const STYLE = 'style="width:1em;height:1em;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;vertical-align:-0.125em"';
const PATHS = {
  sliders: '<path d="M14 17H5"/><path d="M19 7h-9"/><circle cx="17" cy="17" r="3"/><circle cx="7" cy="7" r="3"/>',
  building: '<path d="M10 12h4"/><path d="M10 8h4"/><path d="M14 21v-3a2 2 0 0 0-4 0v3"/><path d="M6 10H4a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-2"/><path d="M6 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16"/>',
  globe: '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>',
  chat: '<path d="M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z"/>',
};
const svg = (name, extra = "") => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true" ${STYLE}${extra}>${PATHS[name]}</svg>`;
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]️?\s?/gu;
const iconFor = (text) => (text.includes("\u{1F3E2}") ? "building" : text.includes("\u{1F310}") ? "globe" : text.includes("⚙") ? "sliders" : "chat");

function tidy(root) {
  // Icon slots: replace the character with an icon.
  for (const el of root.querySelectorAll(".ns-aicon, .ns-ticon, .ns-w-icon")) {
    if (el.dataset.tidy) continue;
    const text = el.textContent;
    if (!text.match(EMOJI)) continue;
    el.dataset.tidy = "1";
    el.innerHTML = svg(iconFor(text));
  }
  // Settings summary and developer toggle start with a gear: put the sliders icon there.
  for (const el of root.querySelectorAll(".ns-devtoggle, summary")) {
    const first = el.firstChild;
    if (first && first.nodeType === 3 && first.nodeValue.trimStart().startsWith("⚙")) {
      first.nodeValue = first.nodeValue.replace(EMOJI, "").trimStart();
      el.insertAdjacentHTML("afterbegin", svg("sliders"));
      el.firstChild.style.marginRight = "0.35em";
    }
  }
  // Anywhere else (help text, headings), drop the character.
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (EMOJI.test(node.nodeValue)) node.nodeValue = node.nodeValue.replace(EMOJI, "");
    EMOJI.lastIndex = 0;
  }
}

export function tidyRuntimeGlyphs(selector = "#agent-app") {
  if (typeof document === "undefined" || typeof MutationObserver === "undefined" || typeof document.createTreeWalker !== "function") return;
  const root = document.querySelector(selector);
  if (!root) return;
  tidy(root);
  let queued = false;
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; tidy(root); });
  }).observe(root, { childList: true, subtree: true, characterData: true });
  // site.js dialogs and the runtime's own dialogs live on <body>.
  new MutationObserver(() => { for (const d of document.querySelectorAll("body > dialog")) tidy(d); }).observe(document.body, { childList: true });
}
