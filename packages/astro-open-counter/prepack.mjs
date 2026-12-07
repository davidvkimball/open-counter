// Copies the build script, the vendored agentify-website build and runtime, and the
// license files into this package before `pnpm pack` or `pnpm publish`, so the repo keeps
// one copy of each.
import { cp, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "../..");
await rm(path.join(here, "vendor"), { recursive: true, force: true });
await cp(path.join(repo, "vendor/agentify-website"), path.join(here, "vendor/agentify-website"), { recursive: true });
await cp(path.join(repo, "scripts/agent-build.mjs"), path.join(here, "agent-build.mjs"));
for (const file of ["LICENSE", "NOTICE"]) await cp(path.join(repo, file), path.join(here, file));
console.log("astro-open-counter: copied agent-build.mjs, vendor/, LICENSE and NOTICE");
