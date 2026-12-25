import { randomUUID } from "node:crypto";

const BASE = (process.env.API_URL ?? "http://localhost:3001/api/v1").replace(/\/+$/, "");
const password = "supersecret123";

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERT FAILED: ${msg}`);
  console.log(`ok - ${msg}`);
}

let token = null;
let ws = null;

async function api(method, path, body, { auth = true, workspace = true, withToken = token, withWs = ws } = {}) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (auth && withToken) headers.Authorization = `Bearer ${withToken}`;
  if (workspace && withWs) headers["X-Workspace-Id"] = withWs;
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

async function register(name) {
  const email = `${name.toLowerCase()}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
  const reg = await api("POST", "/auth/register", { name, email, password, workspaceName: `${name} WS` }, { auth: false, workspace: false });
  assert(reg.status === 201, `register ${name}`);
  const t = reg.json.payload.token;
  const list = await fetch(`${BASE}/workspaces`, { headers: { Authorization: `Bearer ${t}` } }).then((r) => r.json());
  return { token: t, ws: list.payload[0].id };
}

async function makeFolder(name, parentId = null) {
  const r = await api("POST", "/files/folders", { name, parentId });
  assert(r.status === 201, `create folder ${name}`);
  return r.json.payload.id;
}

async function upload(name, content, parentId = null, mimeType = "text/plain") {
  const presign = await api("POST", "/files/upload/presign", {
    name,
    mimeType,
    size: Buffer.byteLength(content),
    parentId,
  });
  assert(presign.status === 200 && presign.json.payload.mode === "SINGLE", `presign ${name}`);
  const put = await fetch(presign.json.payload.uploadUrl, {
    method: "PUT",
    headers: presign.json.payload.headers,
    body: content,
  });
  assert(put.ok, `PUT ${name}`);
  const done = await api("POST", "/files/upload/complete", { uploadId: presign.json.payload.uploadId });
  assert(done.status === 200, `complete ${name}`);
  return done.json.payload;
}

const owner = await register("OwnerHardening");
token = owner.token;
ws = owner.ws;

const file = await upload("alpha.txt", "alpha content");
const folderId = await makeFolder("Folder");
const inner = await upload("inner.txt", "inner content", folderId);
const subId = await makeFolder("Sub", folderId);
const deep = await upload("deep.txt", "deep content", subId);

// ============ 1. File share with maxDownloads = 2 ============
let r = await api("POST", `/files/${file.id}/shares`, { maxDownloads: 2 });
assert(r.status === 201 && r.json.payload.allowDownload === true && r.json.payload.maxDownloads === 2 && r.json.payload.downloadCount === 0, "create file share with maxDownloads=2");
const fileShare = r.json.payload;
assert(typeof fileShare.token === "string", "file share token returned once");

r = await api("GET", `/files/${file.id}/shares`);
assert(r.status === 200 && r.json.payload[0].maxDownloads === 2 && r.json.payload[0].allowDownload === true && r.json.payload[0].downloadCount === 0, "list shares exposes download counters");

r = await api("GET", `/files/${file.id}/shares/${fileShare.id}/events`);
assert(r.status === 200 && Array.isArray(r.json.payload) && r.json.payload.length === 0, "events start empty");

r = await api("GET", `/public/shares/${fileShare.token}`, undefined, { auth: false, workspace: false });
assert(r.status === 200 && r.json.payload.allowDownload === true && r.json.payload.downloadsRemaining === 2, "public meta reports allowDownload + downloadsRemaining=2");

r = await api("POST", `/public/shares/${fileShare.token}/unlock`, {}, { auth: false, workspace: false });
assert(r.status === 200 && r.json.payload.share.downloadsRemaining === 2, "unlock returns remaining downloads");
const fileAccess = r.json.payload.accessToken;

r = await api("GET", `/public/shares/${fileShare.token}/content`, undefined, { auth: false, workspace: false, headers: {} });
const contentReq = () => fetch(`${BASE}/public/shares/${fileShare.token}/content`, { headers: { "X-Share-Token": fileAccess } }).then(async (res) => ({ status: res.status, json: await res.json() }));
let c = await contentReq();
assert(c.status === 200 && c.json.payload.kind === "FILE" && c.json.payload.allowDownload === true && c.json.payload.downloadsRemaining === 2, "file content includes download flags");
assert(!("downloadUrl" in c.json.payload), "file content no longer exposes presigned downloadUrl (downloads must be counted)");

const dl = async (entryId) => {
  const qs = entryId ? `?entryId=${entryId}` : "";
  return api("GET", `/public/shares/${fileShare.token}/download${qs}`, undefined, { auth: false, workspace: false, withToken: null, withWs: null, headers: { "X-Share-Token": fileAccess } });
};
// The helper above doesn't pass custom headers; use raw fetch helper for public calls with header.
const pub = async (path, method = "GET", headers = { "X-Share-Token": fileAccess }) => {
  const res = await fetch(`${BASE}${path}`, { method, headers });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  return { status: res.status, json };
};

r = await pub(`/public/shares/${fileShare.token}/download`);
assert(r.status === 200 && r.json.payload.fileName === "alpha.txt", "download #1 succeeds");
let fetched = await fetch(r.json.payload.url);
assert((await fetched.text()) === "alpha content", "download #1 serves content");

r = await api("GET", `/files/${file.id}/shares`);
assert(r.json.payload[0].downloadCount === 1, "download #1 counted in list");

c = await pub(`/public/shares/${fileShare.token}/content`);
assert(c.status === 200 && c.json.payload.downloadsRemaining === 1, "remaining decremented to 1");

r = await pub(`/public/shares/${fileShare.token}/download`);
assert(r.status === 200, "download #2 succeeds");

r = await pub(`/public/shares/${fileShare.token}/download`);
assert(r.status === 410 && r.json.errorCode === "SHARE_DOWNLOAD_LIMIT_REACHED", "download #3 rejected with 410 limit reached");

c = await pub(`/public/shares/${fileShare.token}/content`);
assert(c.status === 200 && c.json.payload.downloadsRemaining === 0, "remaining is 0 after limit");

r = await api("GET", `/files/${file.id}/shares`);
assert(r.json.payload[0].downloadCount === 2 && r.json.payload[0].maxDownloads === 2, "downloadCount=2 persisted");

r = await api("GET", `/files/${file.id}/shares/${fileShare.id}/events`);
assert(r.status === 200, "events listed");
const allowedKeys = ["id", "shareId", "action", "entryId", "ipAddress", "userAgent", "createdAt"].sort();
assert(r.json.payload.every((e) => JSON.stringify(Object.keys(e).sort()) === JSON.stringify(allowedKeys)), "events expose only safe fields");
const actions = r.json.payload.map((e) => e.action);
assert(actions.filter((a) => a === "UNLOCK").length === 1, "1 UNLOCK event");
assert(actions.filter((a) => a === "VIEW").length === 3, "3 VIEW events");
assert(actions.filter((a) => a === "DOWNLOAD").length === 2, "2 DOWNLOAD events");
assert(r.json.payload.every((e) => typeof e.createdAt === "string" && e.shareId === fileShare.id), "events have timestamps and share id");
assert(r.json.payload[0].action !== undefined, "events newest first");
assert(r.json.payload.some((e) => e.userAgent && e.userAgent.length > 0), "events record user agent");
assert(r.json.payload.some((e) => e.entryId === file.id), "events record entry id");

// ============ 2. View-only folder share ============
r = await api("POST", `/files/${folderId}/shares`, { allowDownload: false });
assert(r.status === 201 && r.json.payload.allowDownload === false && r.json.payload.maxDownloads === null, "create view-only folder share");
const viewShare = r.json.payload;

r = await api("POST", `/public/shares/${viewShare.token}/unlock`, {}, { auth: false, workspace: false });
const viewAccess = r.json.payload.accessToken;
assert(r.json.payload.share.allowDownload === false && r.json.payload.share.downloadsRemaining === null, "unlock view-only: allowDownload false, remaining null");

const pubView = async (path) => {
  const res = await fetch(`${BASE}${path}`, { headers: { "X-Share-Token": viewAccess } });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  return { status: res.status, json };
};

r = await pubView(`/public/shares/${viewShare.token}/content`);
assert(r.status === 200 && r.json.payload.kind === "FOLDER" && r.json.payload.allowDownload === false && r.json.payload.downloadsRemaining === null, "view-only content flags");
assert(r.json.payload.entries.some((e) => e.name === "inner.txt") && r.json.payload.entries.some((e) => e.name === "Sub"), "view-only folder still lists entries");

r = await pubView(`/public/shares/${viewShare.token}/content?parentId=${subId}`);
assert(r.status === 200 && r.json.payload.entries.length === 1 && r.json.payload.entries[0].name === "deep.txt", "view-only folder navigation works");

r = await pubView(`/public/shares/${viewShare.token}/download?entryId=${inner.id}`);
assert(r.status === 403 && r.json.errorCode === "SHARE_DOWNLOAD_DISABLED", "view-only download rejected 403");

let zipRes = await fetch(`${BASE}/public/shares/${viewShare.token}/zip`, { headers: { "X-Share-Token": viewAccess } });
assert(zipRes.status === 403, "view-only ZIP rejected 403");

r = await api("GET", `/files/${folderId}/shares/${viewShare.id}/events`);
assert(r.json.payload.some((e) => e.action === "UNLOCK") && r.json.payload.filter((e) => e.action === "VIEW").length === 2, "view-only events logged (UNLOCK + 2 VIEW, no download events)");
assert(!r.json.payload.some((e) => e.action === "DOWNLOAD" || e.action === "ZIP"), "no download/zip events for view-only share");

// ============ 3. Folder share with maxDownloads = 1 (ZIP consumes one) ============
r = await api("POST", `/files/${folderId}/shares`, { maxDownloads: 1 });
assert(r.status === 201 && r.json.payload.allowDownload === true && r.json.payload.maxDownloads === 1, "create folder share with maxDownloads=1");
const capShare = r.json.payload;
r = await api("POST", `/public/shares/${capShare.token}/unlock`, {}, { auth: false, workspace: false });
const capAccess = r.json.payload.accessToken;
const pubCap = async (path) => {
  const res = await fetch(`${BASE}${path}`, { headers: { "X-Share-Token": capAccess } });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  return { status: res.status, json };
};

r = await pubCap(`/public/shares/${capShare.token}/content`);
assert(r.status === 200 && r.json.payload.downloadsRemaining === 1, "folder share remaining=1");

zipRes = await fetch(`${BASE}/public/shares/${capShare.token}/zip`, { headers: { "X-Share-Token": capAccess } });
assert(zipRes.status === 200 && zipRes.headers.get("content-type") === "application/zip", "folder ZIP succeeds and consumes download");
await zipRes.arrayBuffer();

r = await pubCap(`/public/shares/${capShare.token}/content`);
assert(r.status === 200 && r.json.payload.downloadsRemaining === 0, "remaining=0 after ZIP");

r = await pubCap(`/public/shares/${capShare.token}/download?entryId=${inner.id}`);
assert(r.status === 410 && r.json.errorCode === "SHARE_DOWNLOAD_LIMIT_REACHED", "download after ZIP limit rejected 410");
zipRes = await fetch(`${BASE}/public/shares/${capShare.token}/zip`, { headers: { "X-Share-Token": capAccess } });
assert(zipRes.status === 410, "second ZIP rejected 410");

r = await api("GET", `/files/${folderId}/shares/${capShare.id}/events`);
assert(r.json.payload.filter((e) => e.action === "ZIP").length === 1, "ZIP event logged once");
assert(!r.json.payload.some((e) => e.action === "DOWNLOAD"), "no DOWNLOAD event when only ZIP used");

// ============ 4. Validation ============
r = await api("POST", `/files/${file.id}/shares`, { allowDownload: false });
assert(r.status === 400, "file share with allowDownload=false rejected");
r = await api("POST", `/files/${folderId}/shares`, { allowDownload: false, maxDownloads: 5 });
assert(r.status === 400, "allowDownload=false with maxDownloads rejected");
r = await api("POST", `/files/${folderId}/shares`, { maxDownloads: 0 });
assert(r.status === 400, "maxDownloads=0 rejected");
r = await api("POST", `/files/${folderId}/shares`, { maxDownloads: 1_000_001 });
assert(r.status === 400, "maxDownloads above max rejected");
r = await api("POST", `/files/${folderId}/shares`, { maxDownloads: 1.5 });
assert(r.status === 400, "non-integer maxDownloads rejected");

// ============ 5. Password share: failed unlocks logged ============
r = await api("POST", `/files/${folderId}/shares`, { password: "pw12" });
assert(r.status === 201 && r.json.payload.protected === true, "create password share");
const pwShare = r.json.payload;
r = await api("POST", `/public/shares/${pwShare.token}/unlock`, { password: "wrong" }, { auth: false, workspace: false });
assert(r.status === 403 && r.json.errorCode === "INVALID_SHARE_PASSWORD", "wrong password rejected");
r = await api("POST", `/public/shares/${pwShare.token}/unlock`, {}, { auth: false, workspace: false });
assert(r.status === 403 && r.json.errorCode === "SHARE_PASSWORD_REQUIRED", "missing password rejected");
r = await api("POST", `/public/shares/${pwShare.token}/unlock`, { password: "pw12" }, { auth: false, workspace: false });
assert(r.status === 200, "correct password unlocks");
r = await api("GET", `/files/${folderId}/shares/${pwShare.id}/events`);
assert(r.json.payload.filter((e) => e.action === "UNLOCK_FAILED").length === 2 && r.json.payload.filter((e) => e.action === "UNLOCK").length === 1, "failed + successful unlocks logged");
assert(r.json.payload[0].action === "UNLOCK", "newest event is the successful unlock");

// ============ 6. Events access control & limits ============
r = await api("GET", `/files/${file.id}/shares/${fileShare.id}/events?limit=2`);
assert(r.status === 200 && r.json.payload.length === 2, "events limit=2 respected");
r = await api("GET", `/files/${file.id}/shares/${fileShare.id}/events?limit=0`);
assert(r.status === 400, "events limit=0 rejected");
r = await api("GET", `/files/${file.id}/shares/${fileShare.id}/events?limit=500`);
assert(r.status === 400, "events limit>200 rejected");
r = await api("GET", `/files/${folderId}/shares/${fileShare.id}/events`);
assert(r.status === 404 && r.json.errorCode === "SHARE_NOT_FOUND", "events with mismatched entry/share rejected 404");

const other = await register("OtherHardening");
r = await api("GET", `/files/${file.id}/shares/${fileShare.id}/events`, undefined, { withToken: other.token, withWs: other.ws });
assert(r.status === 404, "other workspace cannot read share events");

// revoke keeps audit trail readable to the owner but public link dies
r = await api("DELETE", `/files/${file.id}/shares/${fileShare.id}`);
assert(r.status === 200, "revoke file share");
r = await api("GET", `/public/shares/${fileShare.token}`, undefined, { auth: false, workspace: false });
assert(r.status === 404, "revoked share hidden publicly");
r = await api("GET", `/files/${file.id}/shares/${fileShare.id}/events`);
assert(r.status === 200 && r.json.payload.length >= 6, "events remain auditable after revoke");

console.log("\nALL SHARE HARDENING SMOKE TESTS PASSED");
