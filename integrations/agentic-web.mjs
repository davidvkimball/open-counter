// Astro integration: rebuilds and validates the agent network before every dev or build
// run, so a broken network fails the build instead of failing in a visitor's browser.
import { buildAgent } from "../scripts/agent-build.mjs";

export default function agenticWeb() {
  return {
    name: "open-counter-agentic-web",
    hooks: {
      "astro:config:setup": async ({ logger }) => {
        const { network } = await buildAgent({ log: (text) => logger.debug(text) });
        logger.info(`Agent network "${network}" built and validated.`);
      },
    },
  };
}
