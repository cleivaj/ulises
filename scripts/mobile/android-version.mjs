// Versão Android derivada de apps/mobile/package.json ("version" semver).
// Uso:
//   node scripts/mobile/android-version.mjs          -> {"version":"0.1.0","code":1000}
//   node scripts/mobile/android-version.mjs --env    -> APP_VERSION_NAME=... / APP_VERSION_CODE=...
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

export function parseVersion(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)/.exec(version);
  if (!match) throw new Error(`Versão semver inválida: ${version}`);
  return { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3]) };
}

/** versionCode monotonicamente crescente: major*1_000_000 + minor*1_000 + patch. */
export function androidVersionCode(version) {
  const { major, minor, patch } = parseVersion(version);
  return major * 1_000_000 + minor * 1_000 + patch;
}

export function readAndroidVersion() {
  const pkg = JSON.parse(readFileSync(resolve(ROOT, "apps/mobile/package.json"), "utf8"));
  return { version: pkg.version, code: androidVersionCode(pkg.version) };
}

const invokedDirectly =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (invokedDirectly) {
  const { version, code } = readAndroidVersion();
  if (process.argv.includes("--env")) {
    console.log(`APP_VERSION_NAME=${version}`);
    console.log(`APP_VERSION_CODE=${code}`);
  } else {
    console.log(JSON.stringify({ version, code }));
  }
}
