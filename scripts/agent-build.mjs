#!/usr/bin/env node
// Builds the open agentic website files into public/ before Astro copies them to dist/.
// 1. Copies the vendored browser runtime to public/runtime.
// 2. Turns agent/<network>.hocon into public/<network>.network.json with the official
//    agentify-website build, which also validates the network and writes the bridge
//    and discovery files.
// 3. Writes public/_headers so Netlify and Cloudflare Pages send the CORS and CSP
//    headers the spec needs.
// Usage: node scripts/agent-build.mjs [--check] [--site <dir>]
//   --site: a folder with agent/<network>.hocon and public/ (default: this project).
import { cp, readdir, rm, writeFile } from "node:fs/promises";
import { existsSync, realpathSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
// In this repo the vendored build sits at the project root; in the published package
// (packages/astro-open-counter) it is copied next to this file.
const vendor = [path.join(here, "vendor/agentify-website"), path.join(root, "vendor/agentify-website")].find((dir) => existsSync(dir));
if (!vendor) throw new Error(`agent-build: the vendored agentify-website build is missing (looked next to ${here} and in ${root}).`);

export async function buildAgent({ check = false, log = console.log, site = root } = {}) {
  const publicDir = path.join(site, "public");
  const runtime = path.join(publicDir, "runtime");
  await rm(runtime, { recursive: true, force: true });
  await cp(path.join(vendor, "runtime"), runtime, { recursive: true });

  const networks = (await readdir(path.join(site, "agent"))).filter((file) => file.endsWith(".hocon"));
  if (networks.length !== 1) {
    throw new Error(`Expected one agent/*.hocon network, found ${networks.length}.`);
  }
  const network = path.basename(networks[0], ".hocon");
  const args = [
    path.join(vendor, "scripts/build_network.mjs"),
    path.join(site, "agent", networks[0]),
    "--manifest", path.join(publicDir, "agent-manifest.json"),
    "--runtime", runtime,
    "--out", path.join(publicDir, `${network}.network.json`),
  ];
  if (check) args.push("--check");
  let report;
  try {
    report = execFileSync(process.execPath, args, { encoding: "utf8" });
  } catch (err) {
    // Show the validator's own report, so a failed Astro build says what is wrong.
    const detail = `${err.stdout || ""}${err.stderr || ""}`.trim();
    throw new Error(`The agent network in agent/${networks[0]} is invalid.\n${detail}`);
  }
  log(report.trim());

  const cors = [
    "/agent-manifest.json",
    `/${network}.network.json`,
    "/links.json",
    "/agent-mcp.json",
    "/.well-known/nsdeploy.json",
    "/.well-known/nsdeploy-agent.json",
  ];
  const headers = cors.map((file) => `${file}\n  Access-Control-Allow-Origin: *`).join("\n")
    + "\n/runtime/sandbox-worker.js\n  Content-Security-Policy: default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'\n";
  await writeFile(path.join(publicDir, "_headers"), headers);
  return { network };
}

// Run as a command. Compare real paths: package managers start bins through symlinks.
const invoked = process.argv[1] && existsSync(process.argv[1]) ? realpathSync(process.argv[1]) : "";
if (invoked === realpathSync(fileURLToPath(import.meta.url))) {
  try {
    const at = process.argv.indexOf("--site");
    // Default site: this repo, or the current folder when run from the published package.
    const packaged = vendor.startsWith(path.join(here, "vendor"));
    const site = at > 0 ? path.resolve(process.argv[at + 1]) : packaged ? process.cwd() : root;
    await buildAgent({ check: process.argv.includes("--check"), site });
  } catch (error) {
    console.error(error.stdout || "", error.stderr || "", error.message);
    process.exitCode = 1;
  }
}
