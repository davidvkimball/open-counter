// Points the visitor desk at Saltline's hosted address, then rebuilds the desk network.
// Usage: node scripts/set-partner-origin.mjs https://saltline.example.com [https://desk.example.com]
// Rewrites the partner origin in the desk's .hocon (tool and consent label), its
// manifest (allowed_peers), desk.js (the page link the assistant gives visitors) and the
// desk page's static Saltline link.
// With the desk origin too, it also rewrites Saltline's .hocon, manifest, shop-data.js
// (the desk link its assistant gives), footer link and hold-window.js (the one site allowed
// to ask for a hold), and rebuilds both networks.
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildAgent } from "./agent-build.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const desk = path.join(root, "peers/visitor-desk");
const files = [
  path.join(desk, "agent/port_gable_desk.hocon"),
  path.join(desk, "public/agent-manifest.json"),
  path.join(desk, "public/js/desk.js"),
  path.join(desk, "public/index.html"),
];

const next = process.argv[2];
if (!next || !/^https?:\/\/[^/]+$/.test(next)) {
  console.error("Usage: node scripts/set-partner-origin.mjs https://saltline.example.com (origin only, no trailing slash)");
  process.exit(1);
}
const manifest = JSON.parse(await readFile(files[1], "utf8"));
const current = manifest.allowed_peers[0];
for (const file of files) {
  const text = await readFile(file, "utf8");
  await writeFile(file, text.split(current).join(next));
}
// Optional second argument: the desk's own origin, for the link on Saltline's page.
const deskOrigin = process.argv[3];
if (deskOrigin) {
  if (!/^https?:\/\/[^/]+$/.test(deskOrigin)) {
    console.error("The desk origin must be an origin only, like https://desk.example.com");
    process.exit(1);
  }
  const pagePath = path.join(root, "src/pages/index.astro");
  const pageText = await readFile(pagePath, "utf8");
  await writeFile(pagePath, pageText.replace(/(<a id="desk-link" href=")[^"]*(")/, `$1${deskOrigin}/$2`));
  // Saltline calls the desk too (ferry times): its network, manifest and shop data name the desk,
  // and the desk is the one caller its hold window accepts.
  const saltManifestPath = path.join(root, "public/agent-manifest.json");
  const deskCurrent = JSON.parse(await readFile(saltManifestPath, "utf8")).allowed_peers[0];
  if (deskCurrent) {
    for (const file of [path.join(root, "agent/saltline_counter.hocon"), saltManifestPath, path.join(root, "public/js/shop-data.js"), path.join(root, "public/bridge/hold-window.js")]) {
      const text = await readFile(file, "utf8");
      await writeFile(file, text.split(deskCurrent).join(deskOrigin));
    }
  }
  await buildAgent({});
  console.log(`Saltline's page links to the desk at ${deskOrigin}/ and its assistant calls ${deskOrigin}/port_gable_desk (run pnpm build).`);
}
await buildAgent({ site: desk });
console.log(`Desk now calls ${next}/saltline_counter (was ${current}).`);
