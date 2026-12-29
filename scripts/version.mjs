#!/usr/bin/env node
// Mantém uma linha de versão única em todos os package.json do monorepo.
//
// Uso:
//   npm run version:bump -- patch      # 0.2.0 -> 0.2.1
//   npm run version:bump -- minor      # 0.2.0 -> 0.3.0
//   npm run version:bump -- major      # 0.2.0 -> 1.0.0
//   npm run version:bump -- 0.4.2      # versão explícita
//
// Atualiza: package.json (raiz), apps/*/package.json, packages/*/package.json
// e o package-lock.json (via npm install --package-lock-only --ignore-scripts).
// A mesma versão define o versionName/versionCode do APK Android (ver
// scripts/mobile/android-version.mjs).
import { readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const arg = (process.argv[2] ?? "").trim();

function bump(version, kind) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (!match) throw new Error(`Versão atual inválida: ${version}`);
  let [major, minor, patch] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (kind === "patch") patch += 1;
  else if (kind === "minor") {
    minor += 1;
    patch = 0;
  } else if (kind === "major") {
    major += 1;
    minor = 0;
    patch = 0;
  } else if (/^\d+\.\d+\.\d+$/.test(kind)) {
    [major, minor, patch] = kind.split(".").map(Number);
  } else {
    throw new Error("Uso: npm run version:bump -- patch|minor|major|<x.y.z>");
  }
  return `${major}.${minor}.${patch}`;
}

function listPackageJsonFiles() {
  const files = [resolve(ROOT, "package.json")];
  for (const group of ["apps", "packages"]) {
    const dir = resolve(ROOT, group);
    if (!existsSync(dir)) continue;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const file = resolve(dir, entry.name, "package.json");
      if (existsSync(file)) files.push(file);
    }
  }
  return files;
}

const rootPkg = JSON.parse(readFileSync(resolve(ROOT, "package.json"), "utf8"));
const nextVersion = bump(rootPkg.version, arg);
const updated = [];

for (const file of listPackageJsonFiles()) {
  const raw = readFileSync(file, "utf8");
  if (!/^\s*"version":\s*"[^"]+"/m.test(raw)) continue;
  const next = raw.replace(/^(\s*"version":\s*)"[^"]+"/m, `$1"${nextVersion}"`);
  if (next !== raw) {
    writeFileSync(file, next);
    updated.push(file.replace(`${ROOT}/`, ""));
  }
}

// Tauri desktop (config + Cargo.toml) acompanham a mesma versão.
const tauriConfPath = resolve(ROOT, "apps/desktop/src-tauri/tauri.conf.json");
if (existsSync(tauriConfPath)) {
  try {
    const conf = JSON.parse(readFileSync(tauriConfPath, "utf8"));
    conf.version = nextVersion;
    writeFileSync(tauriConfPath, JSON.stringify(conf, null, 2) + "\n");
    updated.push("apps/desktop/src-tauri/tauri.conf.json");
  } catch {
    console.warn("Aviso: não consegui atualizar tauri.conf.json");
  }
}
const cargoTomlPath = resolve(ROOT, "apps/desktop/src-tauri/Cargo.toml");
if (existsSync(cargoTomlPath)) {
  const cargo = readFileSync(cargoTomlPath, "utf8");
  const nextCargo = cargo.replace(/^version = "[^"]+"/m, `version = "${nextVersion}"`);
  if (nextCargo !== cargo) {
    writeFileSync(cargoTomlPath, nextCargo);
    updated.push("apps/desktop/src-tauri/Cargo.toml");
  }
}

console.log(`Versão: ${rootPkg.version} -> ${nextVersion}`);
for (const file of updated) console.log(`  updated ${file}`);

const lock = spawnSync("npm", ["install", "--package-lock-only", "--ignore-scripts"], {
  cwd: ROOT,
  stdio: "inherit",
});
if (lock.status !== 0) {
  console.warn("Aviso: npm install --package-lock-only falhou; package-lock pode ficar desatualizado.");
}
