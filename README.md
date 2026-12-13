# Open Counter

**What's different:** another site's AI agent can book at this shop without ever seeing the customer's name. The town visitor desk's assistant asks Saltline to hold bikes, Saltline opens its own window where the visitor checks the hold and types their name, and the desk gets back only the hold code.

Open Counter turns a small-business Astro site into an open agentic website, as defined by the [Worldwide Agentic Web MVP spec](https://github.com/cognizant-ai-labs/agentic-web/blob/main/docs/worldwide_agentic_web_mvp_spec.md).

The demo is **Saltline Cycles & Coffee**, a fictional bike rental and coffee counter at a ferry dock. Visitors can use the page as usual, or ask its assistant: "Do you have 3 e-bikes free this Saturday?", "Which ride suits two adults and a 7 year old?", "Hold 2 cruisers for Sunday under Sam Ortiz." The assistant runs in the visitor's browser on the visitor's own AI key, reads the shop's live page state through the same functions the page uses, and asks before it places a hold. Other agent sites can call the shop's network and read its public hours, menu, prices and availability, and the town's visitor desk can ask it to hold bikes: Saltline opens its own window, where the visitor checks the hold and types their name, and the desk gets back only the hold code.

## For judges: three minutes, no AI key

Live site: (link added at submission) · Video: (link added at submission)

1. On Saltline's page, click **watch the agent work**. A scripted conversation calls the page's real actions: it checks availability, fills the hold form (which flashes), and places the hold after you confirm in the dialog.
2. On the visitor desk, open **No AI key? Watch a replay** and click **Allow** on the card. The desk then really opens Saltline's action bridge on Saltline's origin and reads how many e-bikes are free. Then click **Open Saltline Cycles & Coffee**: Saltline's own window opens with the bikes, date and price, you type a name and click **Hold these bikes**, and the desk shows the hold code. Back on Saltline's page, **find my hold** finds it with that code and your last name (same browser). To run this locally, serve the two sites on their own origins with `pnpm build`, then `pnpm serve:shop` (127.0.0.1:8080) and `pnpm serve:desk` (localhost:8081) in two terminals, and allow pop-ups for the desk's origin: the hold window is a pop-up, and a blocked one holds nothing.
3. In `agent/saltline_counter.hocon`, line 92, change `"ride_planner"` to `"ride_plannr"` and run `pnpm build`. The build stops (undo the edit afterwards):

```text
ERROR: Runtime validation: Agent 'saltline_counter' references missing tool 'ride_plannr'.
ERROR: ride_planner: no agent lists it in "tools", so it can never be called. Add it to a caller or delete it.
FAILED with 2 error(s).
```

How the two sites fit together (each arrow waits for the visitor's Allow):

```text
 visitor's browser (their AI key stays here, sent only to their chosen model provider)
 +-----------------------------------+        +-----------------------------------+
 | Saltline Cycles & Coffee          |  asks  | Port Gable Visitor Desk           |
 | saltline_counter + ride_planner   | -----> | port_gable_desk                   |
 |                                   | <----- |                                   |
 | bridge: get_shop_state,           |  asks  | bridge: get_desk_info             |
 |   check_availability (read only), |        |   (read only)                     |
 |   hold_bikes (desk only, opens    |        |                                   |
 |   Saltline's own window)          |        |                                   |
 +-----------------------------------+        +-----------------------------------+
   The partner's network runs in the caller's page, on the visitor's model; it reads
   the partner's site only through that site's bridge, in a frame on its own origin.
   A hold asked for by the desk is placed in a window on Saltline's origin, after the
   visitor types their name there; the desk never sees the name.
```

The sites are fictional, and holds are kept in each visitor's own browser (there is no server), so other visitors do not see them. A real shop can also have each hold sent to it through its host's form service (see "Holds can reach the owner" below). A hold made through the desk is saved in Saltline's own storage in that browser, because Saltline's window is a page on Saltline's origin, so Saltline's page shows it.

![Saltline's home page: the headline, the hold button, and the live rental board printed as a yellow claim ticket](docs/shot-home.png)

![The no-key replay: the assistant checks availability, then fills the hold form on the page, which flashes so you can see what the agent changed](docs/shot-replay.png)

![Saltline's own hold window, opened when the visitor desk's assistant asks Saltline to hold bikes: the bikes, date, length and total, and a name field the desk never sees](docs/shot-hold-window.png)

![The Port Gable Visitor Desk, a second site whose assistant asks Saltline's network after the visitor agrees](docs/shot-desk.png)

![After Allow: the desk reads Saltline's public availability (the demo's seeded data) through Saltline's bridge, on Saltline's own origin](docs/shot-desk-answer.png)

## Why Astro

Most small businesses that have a modern site have a static one. Open Counter keeps it that way:

- **One source of truth.** `public/js/shop-data.js` holds the hours, menu, bikes and prices. The Astro page renders it, the page's forms use it, and the agent's actions read it. The assistant reads the same facts the page shows, and its grounding rules keep it to them.
- **The build checks the agent.** The Astro integration in `integrations/agentic-web.mjs` runs before every `astro dev` and `astro build`. It copies the browser runtime, compiles `agent/saltline_counter.hocon` into the published network JSON with the official agentify-website build, validates it, writes the action bridge and discovery files, and writes `_headers` with the CORS and CSP headers the spec needs. A broken network fails the build instead of failing in a visitor's browser.
- **Static hosting.** No server code. Any static host works; `_headers` covers Netlify and Cloudflare Pages.
- **Holds can reach the owner, still with no server (optional, off by default).** Set `holdInbox` in `public/js/shop-data.js` to `"netlify"` and every real hold (made on the page, by the assistant, or through the desk's hold window) is also posted to Netlify Forms on the shop's own site: code, name, bikes, date, length and total. It appears under the site's Forms tab, and Netlify can email the owner for each one. The hidden form in `src/pages/index.astro` tells Netlify the fields at deploy time. A form endpoint URL the owner controls works too. The replays' demo holds are never sent. Turned off (`null`), holds stay in the visitor's browser only.

## What it publishes

| File | Purpose |
|---|---|
| `/agent-manifest.json` | The site's networks, default router (hosted Otari), peer policy, linking and actions |
| `/saltline_counter.network.json` | Two-agent network: `saltline_counter` (front) and `ride_planner` (specialist) |
| `/links.json` | Network-level links (empty: the partner call to the visitor desk is declared as a tool in the network) |
| `/agent-mcp.json`, `/.well-known/nsdeploy*.json` | Discovery files |
| `/bridge/action-bridge.html` | Lets other agent sites read the shop's public data |
| `/runtime/` | The browser runtime |

The network URL is `https://<host>/saltline_counter`.

### Site actions

| Action | Effect | Wraps |
|---|---|---|
| `get_shop_state` | read | `ShopPage.getState()` |
| `check_availability` | read (also shared with every site through the bridge) | `ShopPage.checkAvailability()` |
| `fill_hold_form` | write (the visitor can change the form) | `ShopPage.fillHoldForm()` |
| `place_hold` | irreversible (the visitor confirms in a dialog) | `ShopPage.placeHold()` |
| `look_up_hold` | read | `ShopPage.lookUpHold()` |

## Spec conformance (the MVP spec's seven checks)

| Check (spec section 6) | Where | Proof |
|---|---|---|
| 1. Two-agent network and manifest on ordinary static hosting | `agent/saltline_counter.hocon` (front agent `saltline_counter`, specialist `ride_planner`), `public/agent-manifest.json`, `links.json`, `_headers` (CORS) | `pnpm test` runs the official build check on both sites |
| 2. Runs in the browser with the site's default router and with the visitor's own key | official runtime in `public/runtime/`, settings panel on the page | live check with a real key (see the video) |
| 3. Calls an internal agent and a grounded capability | `ride_planner` delegation; five site actions in `public/site-actions.js` that call the same `ShopPage` methods as the page's forms | `tests/agentified.test.mjs` |
| 4. Loads a named network from a second origin after approval | `peers/visitor-desk/` calls `/saltline_counter` after a consent card, and Saltline calls the desk's `/port_gable_desk` for ferry times | `pnpm check:link` and `check_partner.mjs` the other way (official partner check), linking tests in both directions |
| 5. The peer never gets the key or changes the router | Saltline's network runs on the desk visitor's model | linking tests L2, L4, L12 |
| 6. Private context does not reach the peer | network rules plus the bridge's read-only actions | linking test L13 |
| 7. Fails closed: invalid network, cycle, over budget, denied origin | runtime checks plus the build, which refuses an invalid network | linking tests L9, L5, L6, L7, L14, L10 |

No AI key? The page's **watch the agent work** button plays a scripted conversation that calls the real page actions: it checks availability, asks `ride_planner` for a route, fills the hold form, and places the hold only after you confirm in a dialog. The page actions are real; the assistant's wording and the ride planner's reply are scripted, and no model runs.

## Run it

Needs Node 22 or newer and pnpm.

```shell
pnpm install
pnpm dev          # http://localhost:4321
pnpm test         # astro build, both network checks, 75 tests with a scripted model
```

To chat, open **AI model settings** in the assistant section and paste a key for hosted Otari or another provider listed there. Use a key with a low spending limit: on localhost the runtime keeps it in a cookie other local sites can read.

## Linked site: Port Gable Visitor Desk

`peers/visitor-desk/` is a second, plain static site on a second origin: the town's visitor desk, with ferry times, fares, parking and events. Its assistant can ask Saltline's network about bikes. Before anything is sent, a consent card shows "Saltline Cycles & Coffee", its host and the first 140 characters of the request. **Always allow** skips the card for that host until the page is reloaded.

- Saltline's network then runs in the desk visitor's browser, on that visitor's key and model, within the desk's step limit. It gets the reads Saltline's bridge shares (`get_shop_state`, `check_availability`), each run in a hidden frame on Saltline's origin, and one write, `hold_bikes`, shared only with the desk's origin.
- **The desk can hold bikes at Saltline.** `hold_bikes` (public/bridge/hold-window.js, made from the runtime's write-window template) takes only the bike, count, date and length. The call opens Saltline's own window (a top-level page on Saltline's origin, not a frame in the desk's page), which checks the request with the same `ShopPage` rules as the page's hold form, shows the bikes, date, length and total, and asks for the visitor's name. **Hold these bikes** places the hold with the page's own `fillHoldForm` and `placeHold`; the desk gets back the code, what was held and the total, never the name. **Cancel**, or closing the window, holds nothing. A refused request (closed day, too many bikes) gets Saltline's reason, which the window also shows ("Nothing was held") before it closes. The desk's availability read runs in a hidden frame, which browsers give separate storage, so it does not count holds this visitor already made; the hold window does, and refuses with the real count.
- The desk's rules tell its assistant never to put names, emails, phone numbers or hold codes in a request. The runtime does not filter requests, so the visitor checks the card.
- **No AI key?** The desk has its own "Watch a replay": the wording and the consent card are drawn by the replay, but **Allow** gates a real call: after it the page really opens Saltline's bridge on Saltline's origin and reads e-bike availability for the next Saturday. **Don't allow** sends nothing. It then offers to hold the bikes: **Open Saltline Cycles & Coffee** opens Saltline's real hold window, and the hold you confirm there is real (in this browser).
- **The link goes both ways.** Saltline's assistant asks the desk about ferry times ("Which boat back to Seacrest after a half-day ride from 10:00?"), with the same card first. If the desk's network would then call Saltline back, the runtime skips that call (no loops). The linking tests run every check in both directions.
- Other sites can call the desk too, at `https://<desk host>/port_gable_desk`.

Try both on one machine (two host names, so the runtime's key cookie does not cross):

```shell
pnpm build && pnpm agent:build
pnpm serve:shop     # http://127.0.0.1:8080/
pnpm serve:desk     # http://localhost:8081/
pnpm check:link     # official partner check: can the desk call Saltline?
node vendor/agentify-website/scripts/check_partner.mjs http://localhost:8081/port_gable_desk --origin http://127.0.0.1:8080   # and Saltline call the desk?
```

Before hosting, point each site at the other's real address (the desk's network, manifest and links; Saltline's network, manifest, shop data and footer link), then rebuild:

```shell
node scripts/set-partner-origin.mjs https://<saltline host> https://<desk host>
pnpm build
pnpm check:deploy   # fails if either site still points at localhost or 127.0.0.1
```

## Make your own

1. Replace `public/js/shop-data.js` and `public/js/shop.js` with your business's data and rules.
2. Register your operations in `public/site-actions.js`; share public reads in `public/bridge/bridge-actions.js`.
3. Edit `agent/<network>.hocon` and `public/agent-manifest.json`.
4. `pnpm build` and deploy `dist/` anywhere static.

The smallest working example is the visitor desk in `peers/visitor-desk/`: plain HTML, one network, one read action (`get_desk_info`), one partner. Your business logic and actions are yours to write; what Open Counter gives you is the build that compiles and checks the network, the bridge and the headers, and the patterns above.

### Reuse the build check in another Astro site

The build check is packaged as **astro-open-counter** in `packages/astro-open-counter/` (Apache 2.0). It works in any Astro project with `agent/<network>.hocon` and `public/agent-manifest.json`:

```sh
pnpm add -D astro-open-counter   # once published; until then build a tarball:
cd packages/astro-open-counter && pnpm pack   # then pnpm add -D ./astro-open-counter-0.1.0.tgz in your site
```

```js
// astro.config.mjs
import { defineConfig } from "astro/config";
import openCounter from "astro-open-counter";

export default defineConfig({
  integrations: [openCounter()], // options: { site: "path/to/folder", check: true }
});
```

`pnpm pack` copies the build script and the vendored agentify-website build into the package first (`prepack.mjs`), so the repo keeps one copy. Checked Dec 6, 2026: the packed tarball installed into a fresh copy of the Saltline site builds it with `check: true`, and its `open-counter-build` command works for non-Astro sites. `tests/package.test.mjs` keeps that true: it lays the package out as `pnpm pack` does, builds a copy of the visitor desk (no Astro) with `open-counter-build`, and checks that a copy naming a missing agent fails the build.

Or, without the package, copy `integrations/`, `scripts/agent-build.mjs` and `vendor/agentify-website/` into your project, then:

```js
// astro.config.mjs
import { defineConfig } from "astro/config";
import agenticWeb from "./integrations/agentic-web.mjs";

export default defineConfig({
  integrations: [agenticWeb()], // options: { site: "path/to/folder", check: true }
});
```

Every `astro dev` and `astro build` then copies the browser runtime, compiles and validates the network with the official agentify-website build, writes the bridge and discovery files and the `_headers` CORS rules, and stops the build with the validator's message if the network is broken.

## Credits and license

The browser runtime, build script and test harness in `vendor/agentify-website/` come from [cognizant-ai-labs/agentic-web](https://github.com/cognizant-ai-labs/agentic-web) (commit in `vendor/agentify-website/UPSTREAM.txt`), which builds on [nsdeploy](https://github.com/cognizant-ai-lab/nsdeploy). Both are Apache 2.0. Open Counter is Apache 2.0 as well; see `LICENSE` and `NOTICE`.

The motion library (Motion, MIT), the paper grain technique, the icons and the fonts are listed with their licenses in `CREDITS.md`. `docs/social.png` is a 1200 x 630 card for link previews.

Saltline Cycles & Coffee, Port Gable and everyone in the demo are fictional.
