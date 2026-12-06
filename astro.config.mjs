import { defineConfig } from "astro/config";
import agenticWeb from "./integrations/agentic-web.mjs";

export default defineConfig({
  integrations: [agenticWeb()],
});
