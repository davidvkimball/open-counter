# astro-open-counter

An Astro integration that turns a static Astro site into an open agentic website, following the Worldwide Agentic Web MVP spec. Before every `astro dev` and `astro build` it:

1. copies the nsdeploy browser runtime into `public/runtime`,
2. compiles `agent/<network>.hocon` into `public/<network>.network.json` with the official agentify-website build, which validates the network and writes the bridge and discovery files,
3. writes `public/_headers` with the CORS and CSP headers the spec needs (Netlify and Cloudflare Pages read it).

If the network is invalid, the build stops, so a broken agent never ships.

## Install

```sh
pnpm add -D astro-open-counter
```

```js
// astro.config.mjs
import { defineConfig } from "astro/config";
import openCounter from "astro-open-counter";

export default defineConfig({
  integrations: [openCounter()], // options: { site: "path/to/folder", check: true }
});
```

Your project needs `agent/<network>.hocon` (one network) and `public/agent-manifest.json`. See the Saltline demo shop in the Open Counter repository for a complete example, including the site actions the agent calls.

There is also a command for sites that don't use Astro: `pnpm exec open-counter-build --site path/to/site`.

## License

Apache 2.0. Includes the agentify-website build and the nsdeploy browser runtime (Apache 2.0); see NOTICE.
