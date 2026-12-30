// Corre todos os smoke tests E2E contra uma API já a correr (com Postgres/MinIO,
// worker de thumbnails e ffmpeg/poppler-utils/unzip/psql disponíveis).
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const scripts = [
  "phase0.mjs",
  "phase1.mjs",
  "folder-shares.mjs",
  "multipart.mjs",
  "share-hardening.mjs",
  "thumbnails.mjs",
  "media-thumbnails.mjs",
  "search.mjs",
  "zip-big.mjs",
];

const results = [];
let failed = false;

for (const script of scripts) {
  console.log(`\n══════════════════════════════════════════════════════════════`);
  console.log(`▶ ${script}`);
  console.log(`══════════════════════════════════════════════════════════════`);
  const started = Date.now();
  const result = spawnSync(process.execPath, [resolve(here, script)], {
    stdio: "inherit",
    env: process.env,
  });
  const duration = ((Date.now() - started) / 1000).toFixed(1);
  const ok = result.status === 0;
  results.push({ script, ok, duration });
  if (!ok) {
    failed = true;
    console.error(`✗ ${script} failed (exit ${result.status ?? "signal"})`);
    break;
  }
  console.log(`✓ ${script} (${duration}s)`);
}

console.log(`\n══════════════════════════════════════════════════════════════`);
console.log("Smoke summary:");
for (const item of results) {
  console.log(` ${item.ok ? "✓" : "✗"} ${item.script} (${item.duration}s)`);
}
if (failed) process.exit(1);
console.log("All smoke suites passed.");
