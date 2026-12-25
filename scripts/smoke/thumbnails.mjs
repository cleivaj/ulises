import { createHash, randomUUID } from "node:crypto";
import sharp from "sharp";

const BASE = (process.env.API_URL ?? "http://localhost:3001/api/v1").replace(/\/+$/, "");
const password = "supersecret123";
let token = null;
let ws = null;

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERT FAILED: ${msg}`);
  console.log(`ok - ${msg}`);
}

async function api(method, path, body) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  if (ws) headers["X-Workspace-Id"] = ws;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: res.status, json };
}

async function upload({ name, content, mimeType, parentId = null, fileId = null }) {
  const size = content.length;
  let r;
  if (fileId) {
    r = await api("POST", "/files/upload/presign", { fileId, name, mimeType, size });
  } else {
    r = await api("POST", "/files/upload/presign", { name, mimeType, size, parentId });
  }
  assert(r.status === 200, `presign ${name}`);
  const put = await fetch(r.json.payload.uploadUrl, {
    method: "PUT",
    headers: r.json.payload.headers,
    body: content,
  });
  assert(put.ok, `PUT ${name}`);
  const sha256 = createHash("sha256").update(content).digest("hex");
  const done = await api("POST", "/files/upload/complete", { uploadId: r.json.payload.uploadId, sha256 });
  assert(done.status === 200, `complete ${name}`);
  return done.json.payload;
}

async function thumbnail(entryId) {
  const r = await api("GET", `/files/${entryId}/thumbnail`);
  assert(r.status === 200, `GET thumbnail ${entryId} (${r.status})`);
  return r.json.payload;
}

async function waitForThumbnail(entryId, wanted, timeoutMs = 20000) {
  const start = Date.now();
  let last = null;
  let seenPending = false;
  while (Date.now() - start < timeoutMs) {
    last = await thumbnail(entryId);
    if (last.status === "PENDING" || last.status === "PROCESSING") seenPending = true;
    if (last.status === wanted) return { payload: last, seenPending, elapsed: Date.now() - start };
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`thumbnail ${entryId} did not reach ${wanted}: ${JSON.stringify(last)}`);
}

// register
const email = `thumbs-${Date.now()}@example.com`;
let r = await api("POST", "/auth/register", { name: "Thumbs", email, password, workspaceName: "Thumbs WS" });
assert(r.status === 201, "register");
token = r.json.payload.token;
r = await fetch(`${BASE}/workspaces`, { headers: { Authorization: `Bearer ${token}` } }).then((x) => x.json());
ws = r.payload[0].id;

const wide = await sharp({
  create: { width: 1200, height: 600, channels: 3, background: { r: 30, g: 64, b: 175 } },
})
  .png()
  .toBuffer();
const tall = await sharp({
  create: { width: 800, height: 1000, channels: 3, background: { r: 244, g: 114, b: 182 } },
})
  .jpeg()
  .toBuffer();
const small = await sharp({
  create: { width: 80, height: 40, channels: 4, background: { r: 34, g: 197, b: 94, alpha: 1 } },
})
  .png()
  .toBuffer();
const corrupt = Buffer.from("this is definitely not a png file");

// 1. Wide PNG -> 400x200 webp
const wideEntry = await upload({ name: "wide.png", content: wide, mimeType: "image/png" });
const wideThumb = await waitForThumbnail(wideEntry.id, "READY");
assert(wideThumb.payload.width === 400 && wideThumb.payload.height === 200, "wide PNG thumbnail is 400x200");
assert(typeof wideThumb.payload.url === "string" && wideThumb.payload.url.length > 0, "ready thumbnail returns presigned url");
let fetched = await fetch(wideThumb.payload.url);
let bytes = Buffer.from(await fetched.arrayBuffer());
assert(fetched.ok && (fetched.headers.get("content-type") ?? "").includes("image/webp"), "thumbnail url serves image/webp");
assert(bytes.subarray(0, 4).toString("ascii") === "RIFF" && bytes.subarray(8, 12).toString("ascii") === "WEBP", "thumbnail bytes are WebP");
assert(bytes.length > 100 && bytes.length < wide.length, "thumbnail is smaller than original");

// 2. Tall JPEG -> 320x400
const tallEntry = await upload({ name: "tall.jpg", content: tall, mimeType: "image/jpeg" });
const tallThumb = await waitForThumbnail(tallEntry.id, "READY");
assert(tallThumb.payload.width === 320 && tallThumb.payload.height === 400, "tall JPEG thumbnail is 320x400");

// 3. Small PNG is not upscaled
const smallEntry = await upload({ name: "small.png", content: small, mimeType: "image/png" });
const smallThumb = await waitForThumbnail(smallEntry.id, "READY");
assert(smallThumb.payload.width === 80 && smallThumb.payload.height === 40, "small PNG thumbnail keeps 80x40 (no upscale)");

// 4. Non-image and SVG -> NONE, no worker processing
const zipEntry = await upload({ name: "archive.zip", content: Buffer.from("PK fake zip"), mimeType: "application/zip" });
let t = await thumbnail(zipEntry.id);
assert(t.status === "NONE" && t.url === null, "non-media file thumbnail status NONE");
const svgEntry = await upload({ name: "logo.svg", content: Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>"), mimeType: "image/svg+xml" });
t = await thumbnail(svgEntry.id);
assert(t.status === "NONE", "SVG is not thumbnailed (NONE)");

// 5. Corrupt image -> FAILED after bounded attempts
const corruptEntry = await upload({ name: "corrupt.png", content: corrupt, mimeType: "image/png" });
const corruptResult = await waitForThumbnail(corruptEntry.id, "FAILED", 25000);
assert(corruptResult.payload.url === null && corruptResult.payload.width === null, "failed thumbnail has no url/width");
await new Promise((r) => setTimeout(r, 4000));
t = await thumbnail(corruptEntry.id);
assert(t.status === "FAILED", "failed thumbnail stays FAILED (no infinite retry)");

// 6. Dedupe: same content shares the existing blob + thumbnail
const copy = await upload({ name: "wide-copy.png", content: wide, mimeType: "image/png" });
const copyThumb = await thumbnail(copy.id);
assert(copyThumb.status === "READY" && copyThumb.width === 400 && copyThumb.height === 200, "deduped upload shares ready thumbnail");
const copyFetched = await fetch(copyThumb.url);
assert(copyFetched.ok && (await copyFetched.arrayBuffer()).byteLength === bytes.length, "deduped thumbnail url works");

// 7. New version regenerates the thumbnail for the new content
const newVersion = await upload({ fileId: tallEntry.id, name: "tall.jpg", content: wide, mimeType: "image/png" });
assert(newVersion.id === tallEntry.id && newVersion.version === 2, "new version uploaded (v2)");
const v2Thumb = await waitForThumbnail(tallEntry.id, "READY");
// The blob for wide content already had a READY thumbnail; wait ensures the entry points to it now.
assert(v2Thumb.payload.width === 400 && v2Thumb.payload.height === 200, "v2 thumbnail reflects new content dimensions");

// 8. Trashed entry hides thumbnail; restore brings it back
r = await api("DELETE", `/files/${wideEntry.id}`);
assert(r.status === 200, "trash entry");
r = await api("GET", `/files/${wideEntry.id}/thumbnail`);
assert(r.status === 404, "trashed entry thumbnail 404");
r = await api("POST", `/files/${wideEntry.id}/restore`);
assert(r.status === 200, "restore entry");
const restored = await thumbnail(wideEntry.id);
assert(restored.status === "READY" && restored.url, "restored entry thumbnail available again");

// 9. Folder / unknown ids
r = await api("POST", "/files/folders", { name: "Folder" });
const folderId = r.json.payload.id;
r = await api("GET", `/files/${folderId}/thumbnail`);
assert(r.status === 400 && r.json.errorCode === "NOT_A_FILE", "folder thumbnail rejected");
r = await api("GET", `/files/${randomUUID()}/thumbnail`);
assert(r.status === 404, "unknown entry thumbnail 404");

console.log("\nALL THUMBNAIL SMOKE TESTS PASSED");
