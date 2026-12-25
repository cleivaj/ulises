// Filtros de busca: mime (prefixo), datas (modifiedAfter/Before), kind e paginação.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import sharp from "sharp";

const BASE = (process.env.API_URL ?? "http://localhost:3001/api/v1").replace(/\/+$/, "");
const assert = (condition, message) => {
  if (!condition) throw new Error(`ASSERT FAILED: ${message}`);
  console.log(`ok - ${message}`);
};

const email = `search-${Date.now()}@example.com`;
const reg = await fetch(`${BASE}/auth/register`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ name: "Search", email, password: "supersecret123", workspaceName: "Search WS" }),
}).then((r) => r.json());
const token = reg.payload.token;
const ws = (
  await fetch(`${BASE}/workspaces`, { headers: { Authorization: `Bearer ${token}` } }).then((r) => r.json())
).payload[0].id;
const headers = {
  Authorization: `Bearer ${token}`,
  "X-Workspace-Id": ws,
  "Content-Type": "application/json",
};

async function api(method, path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${JSON.stringify(json)}`);
  return json.payload;
}

async function upload(name, content, mimeType) {
  const presign = await api("POST", "/files/upload/presign", { name, mimeType, size: content.length });
  const put = await fetch(presign.uploadUrl, { method: "PUT", headers: presign.headers, body: content });
  assert(put.ok, `PUT ${name}`);
  return api("POST", "/files/upload/complete", {
    uploadId: presign.uploadId,
    sha256: createHash("sha256").update(content).digest("hex"),
  });
}

async function search(params) {
  const qs = new URLSearchParams({ q: "alpha", ...params }).toString();
  return api("GET", `/files/search?${qs}`);
}

const png = await sharp({
  create: { width: 64, height: 48, channels: 3, background: { r: 80, g: 70, b: 229 } },
})
  .png()
  .toBuffer();
const pdf = readFileSync(new URL("./fixtures/tiny.pdf", import.meta.url));

await upload("alpha-photo.png", png, "image/png");
await upload("alpha-note.txt", Buffer.from("alpha note"), "text/plain");
await upload("alpha-doc.pdf", pdf, "application/pdf");

let r = await search({});
assert(r.total === 3 && r.items.length === 3, "search q=alpha finds 3 files");
assert(typeof r.limit === "number" && typeof r.offset === "number", "search response includes limit/offset");

r = await search({ mime: "image/" });
assert(r.total === 1 && r.items[0].name === "alpha-photo.png", "mime=image/ filters images");
r = await search({ mime: "application/pdf" });
assert(r.total === 1 && r.items[0].name === "alpha-doc.pdf", "mime=application/pdf filters PDFs");
r = await search({ mime: "text/" });
assert(r.total === 1 && r.items[0].name === "alpha-note.txt", "mime=text/ filters text files");
r = await search({ mime: "video/" });
assert(r.total === 0 && r.items.length === 0, "mime=video/ matches nothing here");

const past = new Date(Date.now() - 60 * 60 * 1000).toISOString();
const future = new Date(Date.now() + 60 * 60 * 1000).toISOString();
r = await search({ modifiedAfter: past });
assert(r.total === 3, "modifiedAfter in the past matches new files");
r = await search({ modifiedAfter: future });
assert(r.total === 0, "modifiedAfter in the future matches nothing");
r = await search({ modifiedBefore: past });
assert(r.total === 0, "modifiedBefore in the past matches nothing");
r = await search({ modifiedBefore: future });
assert(r.total === 3, "modifiedBefore in the future matches new files");

r = await search({ kind: "FILE", mime: "text/" });
assert(r.total === 1 && r.items[0].name === "alpha-note.txt", "kind=FILE combines with mime");
r = await search({ kind: "FOLDER" });
assert(r.total === 0, "kind=FOLDER excludes files");

r = await search({ sort: "name", order: "asc", limit: "2", offset: "0" });
assert(r.total === 3 && r.items.length === 2 && r.limit === 2 && r.offset === 0, "pagination page 1");
assert(r.items[0].name === "alpha-doc.pdf" && r.items[1].name === "alpha-note.txt", "page 1 sorted by name asc");
r = await search({ sort: "name", order: "asc", limit: "2", offset: "2" });
assert(r.items.length === 1 && r.items[0].name === "alpha-photo.png", "pagination page 2");

const badDate = await fetch(`${BASE}/files/search?q=alpha&modifiedAfter=not-a-date`, { headers });
assert(badDate.status === 400, "invalid modifiedAfter rejected with 400");
const badMime = await fetch(`${BASE}/files/search?q=alpha&mime=`, { headers });
assert(badMime.status === 400, "empty mime rejected with 400");

console.log("\nSEARCH FILTERS SMOKE PASSED");
