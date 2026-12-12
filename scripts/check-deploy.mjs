// Run before deploying: fails if either site still points at a local address.
// The demo is wired for local testing (Saltline on 127.0.0.1:8080, the desk on localhost:8081);
// `node scripts/set-partner-origin.mjs <saltline origin> <desk origin>` rewrites that. An HTTPS
// page that still calls http://localhost would fail in every visitor's browser.
// Usage: node scripts/check-deploy.mjs [dir ...]   (defaults: dist and peers/visitor-desk/public)
// The vendored runtime/ folders are skipped: they mention localhost in their own dev checks.
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dirs = process.argv.slice(2).length ? process.argv.slice(2) : [path.join(root, "dist"), path.join(root, "peers/visitor-desk/public")];
const local = /\bhttps?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/g;

async function* files(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "runtime" && entry.name !== "node_modules") yield* files(full);
    } else if (/\.(html|js|mjs|json|hocon|txt|xml)$/.test(entry.name)) yield full;
  }
}

const found = [];
for (const dir of dirs) {
  for await (const file of files(dir)) {
    const hits = new Set((await readFile(file, "utf8")).match(local) ?? []);
    if (hits.size) found.push(`${path.relative(root, file)}: ${[...hits].join(", ")}`);
  }
}
if (found.length) {
  console.error("Not ready to deploy: these files still point at a local address.");
  for (const line of found) console.error(`  ${line}`);
  console.error("Run: node scripts/set-partner-origin.mjs https://<saltline host> https://<desk host>, then pnpm build.");
  process.exit(1);
}
console.log(`Ready to deploy: no local addresses in ${dirs.map((d) => path.relative(root, d) || ".").join(", ")}.`);
