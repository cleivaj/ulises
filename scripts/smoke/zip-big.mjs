// ZIP de pasta aninhada com ~5 MiB: valida extração e hashes (requer `unzip`).
import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execSync } from "node:child_process";

const BASE = (process.env.API_URL ?? "http://localhost:3001/api/v1").replace(/\/+$/, "");
const email = `zipbig-${Date.now()}@example.com`;
const password = "supersecret123";

const reg = await fetch(`${BASE}/auth/register`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ name: "ZipBig", email, password, workspaceName: "ZipBig WS" }),
}).then((r) => r.json());
const token = reg.payload.token;
const ws = (
  await fetch(`${BASE}/workspaces`, { headers: { Authorization: `Bearer ${token}` } }).then((r) => r.json())
).payload[0].id;
const headers = { Authorization: `Bearer ${token}`, "X-Workspace-Id": ws };
const jsonHeaders = { ...headers, "Content-Type": "application/json" };

async function api(method, path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: jsonHeaders,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${JSON.stringify(json)}`);
  return json.payload;
}

const folder = await api("POST", "/files/folders", { name: "BigFolder" });
const sub = await api("POST", "/files/folders", { name: "Nested", parentId: folder.id });
const expected = new Map();
for (let i = 0; i < 5; i++) {
  const name = i % 2 === 0 ? `big-${i}.bin` : `nested-${i}.bin`;
  const parentId = i % 2 === 0 ? folder.id : sub.id;
  const content = randomBytes(1024 * 1024 + i * 137);
  const presign = await api("POST", "/files/upload/presign", {
    name,
    mimeType: "application/octet-stream",
    size: content.length,
    parentId,
  });
  const put = await fetch(presign.uploadUrl, { method: "PUT", headers: presign.headers, body: content });
  if (!put.ok) throw new Error(`PUT ${name} ${put.status}`);
  await api("POST", "/files/upload/complete", { uploadId: presign.uploadId });
  expected.set(
    i % 2 === 0 ? `BigFolder/${name}` : `BigFolder/Nested/${name}`,
    createHash("sha256").update(content).digest("hex"),
  );
}

const res = await fetch(`${BASE}/files/${folder.id}/zip`, { headers });
if (!res.ok) throw new Error(`zip ${res.status}: ${await res.text()}`);
const buffer = Buffer.from(await res.arrayBuffer());

const tmp = mkdtempSync(join(tmpdir(), "ulises-zip-smoke-"));
try {
  const zipPath = join(tmp, "big-folder.zip");
  const extractDir = join(tmp, "extract");
  writeFileSync(zipPath, buffer);
  mkdirSync(extractDir, { recursive: true });
  execSync(`unzip -q "${zipPath}" -d "${extractDir}"`);
  let checked = 0;
  for (const [path, hash] of expected) {
    const data = readFileSync(join(extractDir, path));
    const actual = createHash("sha256").update(data).digest("hex");
    if (actual !== hash) throw new Error(`hash mismatch for ${path}`);
    checked++;
  }
  console.log(`ok - ${checked} files (~5 MiB total) in nested zip match original hashes`);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
console.log("\nBIG ZIP SMOKE PASSED");
