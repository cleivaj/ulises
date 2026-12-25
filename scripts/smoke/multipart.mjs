import { createHash, randomBytes, randomUUID } from "node:crypto";

const BASE = (process.env.API_URL ?? "http://localhost:3001/api/v1").replace(/\/+$/, "");
const password = "supersecret123";
const MI = 1024 * 1024;

let failures = 0;
function assert(cond, msg) {
  if (!cond) {
    failures++;
    console.error(`FAIL - ${msg}`);
    throw new Error(`ASSERT FAILED: ${msg}`);
  }
  console.log(`ok - ${msg}`);
}

let token;
let workspaceId;

async function api(method, path, body, { auth = true, workspace = true, headers = {} } = {}) {
  const h = { ...headers };
  if (body !== undefined) h["Content-Type"] = "application/json";
  if (auth && token) h.Authorization = `Bearer ${token}`;
  if (workspace && workspaceId) h["X-Workspace-Id"] = workspaceId;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: h,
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

async function register(name) {
  const email = `${name.toLowerCase()}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
  const res = await api("POST", "/auth/register", { name, email, password, workspaceName: `${name} WS` }, { auth: false, workspace: false });
  assert(res.status === 201, `register ${name}`);
  const ws = await fetch(`${BASE}/workspaces`, {
    headers: { Authorization: `Bearer ${res.json.payload.token}` },
  }).then((r) => r.json());
  return { token: res.json.payload.token, workspaceId: ws.payload[0].id, email };
}

async function uploadParts(uploadId, buf, partSize, totalParts, partNumbers) {
  const presigned = await api("POST", `/files/upload/${uploadId}/parts/presign`, { partNumbers });
  assert(presigned.status === 200 && presigned.json.payload.parts.length === partNumbers.length, `presign parts [${partNumbers}]`);
  for (const part of presigned.json.payload.parts) {
    const start = (part.partNumber - 1) * partSize;
    const end = Math.min(start + partSize, buf.length);
    const slice = buf.subarray(start, end);
    const put = await fetch(part.url, { method: "PUT", headers: part.headers, body: slice });
    assert(put.ok, `PUT part ${part.partNumber} -> ${put.status}`);
  }
}

const me = await register("Multi");
token = me.token;
workspaceId = me.workspaceId;

// ---------- A. SINGLE still works ----------
const small = Buffer.from("single upload still works " + randomUUID());
let r = await api("POST", "/files/upload/presign", { name: "small.txt", mimeType: "text/plain", size: small.length });
assert(r.status === 200 && r.json.payload.mode === "SINGLE" && typeof r.json.payload.uploadUrl === "string" && r.json.payload.partSize === null && r.json.payload.totalParts === null, "presign small -> SINGLE with uploadUrl");
const singleUploadId = r.json.payload.uploadId;
r = await api("POST", `/files/upload/${singleUploadId}/parts/presign`, { partNumbers: [1] });
assert(r.status === 400, "part presign on SINGLE session rejected");
let put = await fetch((await api("POST", "/files/upload/presign", { name: "small2.txt", mimeType: "text/plain", size: small.length })).json.payload.uploadUrl, {
  method: "PUT",
  headers: { "Content-Type": "text/plain" },
  body: small,
});
await api("DELETE", `/files/upload/${singleUploadId}`);
let presign2 = await api("POST", "/files/upload/presign", { name: "small2.txt", mimeType: "text/plain", size: small.length });
put = await fetch(presign2.json.payload.uploadUrl, { method: "PUT", headers: presign2.json.payload.headers, body: small });
assert(put.ok, "single PUT ok");
r = await api("POST", "/files/upload/complete", { uploadId: presign2.json.payload.uploadId });
assert(r.status === 200 && r.json.payload.name === "small2.txt", "single complete ok");

// ---------- B. MULTIPART new file, out-of-order parts, missing-part retry ----------
const partSize = 8 * MI;
const big = randomBytes(20 * MI + 123);
const bigHash = createHash("sha256").update(big).digest("hex");
r = await api("POST", "/files/upload/presign", { name: "big.bin", mimeType: "application/octet-stream", size: big.length });
assert(r.status === 200 && r.json.payload.mode === "MULTIPART", "presign 20MiB -> MULTIPART");
const mp = r.json.payload;
assert(mp.uploadUrl === null && mp.partSize === partSize && mp.totalParts === 3, "multipart metadata: no uploadUrl, 8MiB parts, 3 total");
const bigUploadId = mp.uploadId;

r = await api("GET", `/files/upload/${bigUploadId}`);
assert(r.status === 200 && r.json.payload.status === "PENDING" && r.json.payload.mode === "MULTIPART" && r.json.payload.uploadedParts.length === 0, "status PENDING with 0 parts");

// validations
r = await api("POST", `/files/upload/${bigUploadId}/parts/presign`, { partNumbers: [0] });
assert(r.status === 400, "partNumber 0 rejected");
r = await api("POST", `/files/upload/${bigUploadId}/parts/presign`, { partNumbers: [4] });
assert(r.status === 400, "partNumber > totalParts rejected");
r = await api("POST", `/files/upload/${bigUploadId}/parts/presign`, { partNumbers: [1, 1] });
assert(r.status === 400, "duplicate part numbers rejected");
r = await api("POST", `/files/upload/${bigUploadId}/parts/presign`, { partNumbers: Array.from({ length: 51 }, (_, i) => i + 1) });
assert(r.status === 400, "batch > 50 rejected");
r = await api("POST", `/files/upload/${bigUploadId}/parts/presign`, { partNumbers: [] });
assert(r.status === 400, "empty part list rejected");

// upload parts 1 and 3 only
await uploadParts(bigUploadId, big, partSize, 3, [3, 1]);
r = await api("GET", `/files/upload/${bigUploadId}`);
assert(r.status === 200 && JSON.stringify(r.json.payload.uploadedParts) === JSON.stringify([1, 3]), "status lists uploaded parts [1,3]");

r = await api("POST", "/files/upload/complete", { uploadId: bigUploadId, sha256: bigHash });
assert(r.status === 400 && r.json.errorCode === "UPLOAD_INCOMPLETE" && r.json.message.includes("missing part 2"), "complete fails while part 2 is missing");

// upload missing part 2 and complete
await uploadParts(bigUploadId, big, partSize, 3, [2]);
r = await api("POST", "/files/upload/complete", { uploadId: bigUploadId, sha256: bigHash });
assert(r.status === 200 && r.json.payload.name === "big.bin" && r.json.payload.size === big.length && r.json.payload.version === 1, "multipart complete creates file with exact size");
const bigFile = r.json.payload;

r = await api("GET", `/files/upload/${bigUploadId}`);
assert(r.status === 200 && r.json.payload.status === "COMPLETED" && r.json.payload.uploadedParts.length === 0, "status COMPLETED after complete");
r = await api("POST", `/files/upload/${bigUploadId}/parts/presign`, { partNumbers: [1] });
assert(r.status === 400, "part presign after complete rejected");

r = await api("GET", `/files/${bigFile.id}/download`);
let dl = await fetch(r.json.payload.url);
let dlBuf = Buffer.from(await dl.arrayBuffer());
assert(dl.ok && dlBuf.length === big.length && createHash("sha256").update(dlBuf).digest("hex") === bigHash, "downloaded multipart file matches original bytes");

// ---------- C. abort / cancel ----------
const med = randomBytes(9 * MI);
r = await api("POST", "/files/upload/presign", { name: "cancel.bin", mimeType: "application/octet-stream", size: med.length });
assert(r.status === 200 && r.json.payload.mode === "MULTIPART" && r.json.payload.totalParts === 2, "presign 9MiB -> 2 parts");
const cancelUploadId = r.json.payload.uploadId;
await uploadParts(cancelUploadId, med, partSize, 2, [1]);
r = await api("DELETE", `/files/upload/${cancelUploadId}`);
assert(r.status === 200, "abort multipart upload");
r = await api("GET", `/files/upload/${cancelUploadId}`);
assert(r.status === 200 && r.json.payload.status === "CANCELLED" && !r.json.payload.uploadedParts.includes(1), "status CANCELLED after abort");
r = await api("DELETE", `/files/upload/${cancelUploadId}`);
assert(r.status === 200, "abort is idempotent");
r = await api("POST", `/files/upload/${cancelUploadId}/parts/presign`, { partNumbers: [2] });
assert(r.status === 400, "part presign on cancelled session rejected");
r = await api("POST", "/files/upload/complete", { uploadId: cancelUploadId });
assert(r.status === 404, "complete on cancelled session rejected");

// ---------- D. multipart new version ----------
const bigV2 = randomBytes(9 * MI + 7);
const bigV2Hash = createHash("sha256").update(bigV2).digest("hex");
r = await api("POST", "/files/upload/presign", { fileId: bigFile.id, name: "big.bin", mimeType: "application/octet-stream", size: bigV2.length });
assert(r.status === 200 && r.json.payload.mode === "MULTIPART" && r.json.payload.totalParts === 2, "multipart presign new version");
await uploadParts(r.json.payload.uploadId, bigV2, partSize, 2, [2, 1]);
r = await api("POST", "/files/upload/complete", { uploadId: r.json.payload.uploadId, sha256: bigV2Hash });
assert(r.status === 200 && r.json.payload.id === bigFile.id && r.json.payload.version === 2 && r.json.payload.size === bigV2.length, "multipart new version -> v2");
r = await api("GET", `/files/${bigFile.id}/versions`);
assert(r.status === 200 && r.json.payload.length === 2 && r.json.payload[0].version === 2, "two versions listed");
r = await api("GET", `/files/${bigFile.id}/download`);
dl = await fetch(r.json.payload.url);
dlBuf = Buffer.from(await dl.arrayBuffer());
assert(createHash("sha256").update(dlBuf).digest("hex") === bigV2Hash, "download serves v2 bytes");

// ---------- E. dedupe with multipart ----------
r = await api("POST", "/files/upload/presign", { name: "copy.bin", mimeType: "application/octet-stream", size: bigV2.length });
assert(r.status === 200 && r.json.payload.mode === "MULTIPART", "presign dedupe multipart");
await uploadParts(r.json.payload.uploadId, bigV2, partSize, 2, [1, 2]);
r = await api("POST", "/files/upload/complete", { uploadId: r.json.payload.uploadId, sha256: bigV2Hash });
assert(r.status === 200 && r.json.payload.name === "copy.bin" && r.json.payload.id !== bigFile.id, "complete dedupe multipart creates entry");
r = await api("GET", `/files/${r.json.payload.id}/download`);
dl = await fetch(r.json.payload.url);
dlBuf = Buffer.from(await dl.arrayBuffer());
assert(createHash("sha256").update(dlBuf).digest("hex") === bigV2Hash, "deduped entry downloads same content");

// ---------- F. cross-tenant / other user cannot touch upload session ----------
const other = await register("Other");
const saved = { token, workspaceId };
token = other.token;
workspaceId = other.workspaceId;
r = await api("POST", "/files/upload/presign", { name: "other.tmp", mimeType: "text/plain", size: 10 });
assert(r.status === 200, "other user presign");
const foreignUploadId = r.json.payload.uploadId;
// presign a fresh multipart session as first user, then try to use it as other
token = saved.token;
workspaceId = saved.workspaceId;
r = await api("POST", "/files/upload/presign", { name: "foreign.bin", mimeType: "application/octet-stream", size: 9 * MI });
const foreignBigId = r.json.payload.uploadId;
token = other.token;
workspaceId = other.workspaceId;
r = await api("GET", `/files/upload/${foreignBigId}`);
assert(r.status === 404, "foreign upload status hidden");
r = await api("POST", `/files/upload/${foreignBigId}/parts/presign`, { partNumbers: [1] });
assert(r.status === 404, "foreign multipart parts presign hidden");
r = await api("DELETE", `/files/upload/${foreignBigId}`);
assert(r.status === 404, "foreign abort hidden");
r = await api("POST", "/files/upload/complete", { uploadId: foreignBigId });
assert(r.status === 404, "foreign complete hidden");
token = saved.token;
workspaceId = saved.workspaceId;
r = await api("DELETE", `/files/upload/${foreignBigId}`);
assert(r.status === 200, "owner aborts foreign test session");

console.log("\nALL MULTIPART SMOKE TESTS PASSED");
