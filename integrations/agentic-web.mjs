// Astro integration: rebuilds and validates the agent network before every dev or build
// run, so a broken network fails the build instead of failing in a visitor's browser.
//
// Use it in any Astro site that has agent/<network>.hocon and public/agent-manifest.json:
//
//   import agenticWeb from "./integrations/agentic-web.mjs";
//   export default defineConfig({ integrations: [agenticWeb()] });
//
// Options:
//   site:  folder holding agent/ and public/ (default: the Astro project root)
//   check: after building, also run the official build's --check pass (default: false)
import { fileURLToPath } from "node:url";
import { buildAgent } from "../scripts/agent-build.mjs";

export default function agenticWeb({ site, check = false } = {}) {
  return {
    name: "open-counter-agentic-web",
    hooks: {
      "astro:config:setup": async ({ config, logger }) => {
        const where = site ?? fileURLToPath(config.root);
        const { network } = await buildAgent({ site: where, log: (text) => logger.debug(text) });
        // The official --check pass verifies the files the build just wrote, so it runs second.
        if (check) await buildAgent({ site: where, check: true, log: (text) => logger.debug(text) });
        logger.info(`Agent network "${network}" built and validated.`);
      },
    },
  };
}
