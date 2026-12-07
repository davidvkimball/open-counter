// The shared tool works on a site other than Saltline: the astro-open-counter package's
// open-counter-build command, assembled as `pnpm pack` assembles it, builds a copy of the
// visitor desk (a plain HTML site with no Astro) and refuses a broken copy.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("../", import.meta.url));

/** The package as prepack.mjs lays it out, plus a copy of the desk, in a temp folder. */
async function setUp() {
  const dir = await mkdtemp(path.join(process.env.TMPDIR || tmpdir(), "open-counter-pkg-"));
  const pkg = path.join(dir, "astro-open-counter");
  await cp(path.join(repo, "packages/astro-open-counter/index.mjs"), path.join(pkg, "index.mjs"));
  await cp(path.join(repo, "packages/astro-open-counter/package.json"), path.join(pkg, "package.json"));
  await cp(path.join(repo, "scripts/agent-build.mjs"), path.join(pkg, "agent-build.mjs"));
  await cp(path.join(repo, "vendor/agentify-website"), path.join(pkg, "vendor/agentify-website"), { recursive: true });
  const site = path.join(dir, "site");
  await cp(path.join(repo, "peers/visitor-desk/agent"), path.join(site, "agent"), { recursive: true });
  await cp(path.join(repo, "peers/visitor-desk/public"), path.join(site, "public"), {
    recursive: true,
    filter: (src) => !src.includes(`${path.sep}runtime`) && !src.endsWith(".network.json") && !src.endsWith("_headers"),
  });
  return { dir, bin: path.join(pkg, "agent-build.mjs"), site };
}

function build(bin, site) {
  try {
    return { code: 0, out: execFileSync(process.execPath, [bin, "--site", site], { encoding: "utf8", stdio: "pipe" }) };
  } catch (error) {
    return { code: error.status, out: `${error.stdout}${error.stderr}` };
  }
}

test("the packaged open-counter-build builds a second, non-Astro site and refuses a broken network", async (t) => {
  const { dir, bin, site } = await setUp();
  t.after(() => rm(dir, { recursive: true, force: true }));
  const ok = build(bin, site);
  assert.equal(ok.code, 0, ok.out);
  assert.ok(existsSync(path.join(site, "public/port_gable_desk.network.json")), "no network JSON written");
  assert.ok(existsSync(path.join(site, "public/runtime")), "no runtime copied");
  assert.match(await readFile(path.join(site, "public/_headers"), "utf8"), /Access-Control-Allow-Origin: \*/);

  const hocon = path.join(site, "agent/port_gable_desk.hocon");
  const text = await readFile(hocon, "utf8");
  await writeFile(hocon, text.replace('"tools": ["', '"tools": ["desk_helpr", "'));
  const broken = build(bin, site);
  assert.notEqual(broken.code, 0, "a network naming a missing agent built anyway");
  assert.match(broken.out, /missing tool 'desk_helpr'/);
});
