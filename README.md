# Open Counter

Open Counter turns a small-business Astro site into an open agentic website, as defined by the [Worldwide Agentic Web MVP spec](https://github.com/cognizant-ai-labs/agentic-web/blob/main/docs/worldwide_agentic_web_mvp_spec.md).

The demo is **Saltline Cycles & Coffee**, a fictional bike rental and coffee counter at a ferry dock. Visitors can use the page as usual, or ask its assistant: "Do you have 3 e-bikes free this Saturday?", "Which ride suits two adults and a 7 year old?", "Hold 2 cruisers for Sunday under Sam Ortiz." The assistant runs in the visitor's browser on the visitor's own AI key, reads the shop's real data through the same functions the page uses, and asks before it places a hold. Other agent sites can call the shop's network and read its public hours, menu, prices and availability.

## Why Astro

Most small businesses that have a modern site have a static one. Open Counter keeps it that way:

- **One source of truth.** `public/js/shop-data.js` holds the hours, menu, bikes and prices. The Astro page renders it, the page's forms use it, and the agent's actions read it. The assistant cannot disagree with the page.
- **The build checks the agent.** The Astro integration in `integrations/agentic-web.mjs` runs before every `astro dev` and `astro build`. It copies the browser runtime, compiles `agent/saltline_counter.hocon` into the published network JSON with the official agentify-website build, validates it, writes the action bridge and discovery files, and writes `_headers` with the CORS and CSP headers the spec needs. A broken network fails the build instead of failing in a visitor's browser.
- **Static hosting.** No server code. Any static host works; `_headers` covers Netlify and Cloudflare Pages.

## What it publishes

| File | Purpose |
|---|---|
| `/agent-manifest.json` | The site's networks, default router (hosted Otari), peer policy, linking and actions |
| `/saltline_counter.network.json` | Two-agent network: `saltline_counter` (front) and `ride_planner` (specialist) |
| `/links.json` | Peer network links (none yet) |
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

## Run it

Needs Node 22 or newer and pnpm.

```shell
pnpm install
pnpm dev          # http://localhost:4321
pnpm test         # astro build, network check, 17 integration tests with a scripted model
```

To chat, open **AI model settings** in the assistant section and paste a key for hosted Otari or another provider listed there. Use a key with a low spending limit: on localhost the runtime keeps it in a cookie other local sites can read.

## Make your own

1. Replace `public/js/shop-data.js` and `public/js/shop.js` with your business's data and rules.
2. Register your operations in `public/site-actions.js`; share public reads in `public/bridge/bridge-actions.js`.
3. Edit `agent/<network>.hocon` and `public/agent-manifest.json`.
4. `pnpm build` and deploy `dist/` anywhere static.

## Credits and license

The browser runtime, build script and test harness in `vendor/agentify-website/` come from [cognizant-ai-labs/agentic-web](https://github.com/cognizant-ai-labs/agentic-web) (commit in `vendor/agentify-website/UPSTREAM.txt`), which builds on [nsdeploy](https://github.com/cognizant-ai-lab/nsdeploy). Both are Apache 2.0. Open Counter is Apache 2.0 as well; see `LICENSE` and `NOTICE`.

Saltline Cycles & Coffee, Port Gable and everyone in the demo are fictional.
