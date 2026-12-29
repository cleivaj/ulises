import { createHash, randomUUID } from "node:crypto";

const BASE = (process.env.API_URL ?? "http://localhost:3001/api/v1").replace(/\/+$/, "");
const email = `smoke-${Date.now()}@example.com`;
const password = "supersecret123";

let token, refreshToken, workspaceId;

async function api(method, path, body, { auth = true, workspace = true } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (auth && token) headers.Authorization = `Bearer ${token}`;
  if (workspace && workspaceId) headers["X-Workspace-Id"] = workspaceId;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json;
  try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  return { status: res.status, json };
}

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERT FAILED: ${msg}`);
  console.log(`ok - ${msg}`);
}

// 1. register
let r = await api("POST", "/auth/register", { name: "Smoke", email, password, workspaceName: "Smoke WS" }, { auth: false, workspace: false });
assert(r.status === 201 && r.json.payload.token, "register returns 201 + token");
token = r.json.payload.token;
refreshToken = r.json.payload.refreshToken;

// 2. me + workspaces
r = await api("GET", "/auth/me", undefined, { workspace: false });
assert(r.status === 200 && r.json.payload.email === email, "me returns user");
r = await api("GET", "/workspaces");
assert(r.status === 200 && r.json.payload.length === 1, "lists 1 workspace");
workspaceId = r.json.payload[0].id;
assert(r.json.payload[0].role === "OWNER", "workspace role OWNER");

// create second workspace
r = await api("POST", "/workspaces", { name: "Second WS" }, { workspace: false });
assert(r.status === 201 && r.json.payload.slug.startsWith("second-ws"), "create extra workspace");
const secondWsId = r.json.payload.id;

// 3. create folders
r = await api("POST", "/files/folders", { name: "Docs" });
assert(r.status === 201 && r.json.payload.kind === "FOLDER", "create folder Docs at root");
const docsId = r.json.payload.id;
r = await api("POST", "/files/folders", { name: "Sub", parentId: docsId });
assert(r.status === 201 && r.json.payload.parentId === docsId, "create nested folder Sub");
const subId = r.json.payload.id;
// duplicate name
r = await api("POST", "/files/folders", { name: "Docs" });
assert(r.status === 409 && r.json.errorCode === "NAME_ALREADY_EXISTS", "duplicate folder rejected 409");

// list root + breadcrumbs
r = await api("GET", "/files");
assert(r.status === 200 && r.json.payload.items.length === 1 && r.json.payload.items[0].id === docsId, "list root has Docs");
assert(r.json.payload.breadcrumbs.length === 1 && r.json.payload.breadcrumbs[0].id === null, "root breadcrumb");
r = await api("GET", `/files?parentId=${subId}`);
assert(r.status === 200 && r.json.payload.breadcrumbs.length === 3, "nested breadcrumbs root > Docs > Sub");

// 4. upload 1
const content = Buffer.from("Hello Ulises! " + randomUUID());
const sha256 = createHash("sha256").update(content).digest("hex");
r = await api("POST", "/files/upload/presign", { name: "hello.txt", mimeType: "text/plain", size: content.length, parentId: docsId });
assert(r.status === 200 && r.json.payload.uploadUrl, "presign upload returns URL");
const { uploadUrl, uploadId, headers } = r.json.payload;
let put = await fetch(uploadUrl, { method: "PUT", headers, body: content });
assert(put.ok, `PUT to storage ok (${put.status})`);
r = await api("POST", "/files/upload/complete", { uploadId, sha256 });
assert(r.status === 200 && r.json.payload.name === "hello.txt" && r.json.payload.size === content.length, "complete upload creates file");
const fileId = r.json.payload.id;

// list docs
r = await api("GET", `/files?parentId=${docsId}`);
assert(r.status === 200 && r.json.payload.items.some((i) => i.id === fileId), "file appears in folder listing");

// 5. download
r = await api("GET", `/files/${fileId}/download`);
assert(r.status === 200 && r.json.payload.url, "download presign works");
const dl = await fetch(r.json.payload.url);
assert(dl.ok, "download URL GET ok");
const dlText = await dl.text();
assert(dlText === content.toString(), "downloaded content matches");

// 6. rename + move
r = await api("PATCH", `/files/${fileId}`, { name: "renamed.txt" });
assert(r.status === 200 && r.json.payload.name === "renamed.txt", "rename file");
r = await api("PATCH", `/files/${fileId}`, { parentId: subId });
assert(r.status === 200 && r.json.payload.parentId === subId, "move file to Sub");
// move folder into own descendant -> 400
r = await api("PATCH", `/files/${docsId}`, { parentId: subId });
assert(r.status === 400 && r.json.errorCode === "INVALID_MOVE", "cannot move folder into descendant");

// 7. search
r = await api("GET", "/files/search?q=renamed");
assert(r.status === 200 && r.json.payload.items.length === 1 && r.json.payload.items[0].id === fileId && r.json.payload.total === 1, "search finds file");

// 8. usage
r = await api("GET", "/files/usage");
assert(r.status === 200 && r.json.payload.usedBytes === content.length && r.json.payload.fileCount === 1, "usage reflects file");

// 9. new version (with dedupe check: different content)
const content2 = Buffer.from("Version two content " + randomUUID());
const sha2 = createHash("sha256").update(content2).digest("hex");
r = await api("POST", "/files/upload/presign", { fileId, name: "renamed.txt", mimeType: "text/plain", size: content2.length });
assert(r.status === 200, "presign new version works with fileId");
const up2 = r.json.payload;
put = await fetch(up2.uploadUrl, { method: "PUT", headers: up2.headers, body: content2 });
assert(put.ok, "PUT v2 ok");
r = await api("POST", "/files/upload/complete", { uploadId: up2.uploadId, sha256: sha2 });
assert(r.status === 200 && r.json.payload.version === 2, "complete v2 -> version 2");
r = await api("GET", `/files/${fileId}/versions`);
assert(r.status === 200 && r.json.payload.length === 2 && r.json.payload[0].version === 2, "lists 2 versions");
r = await api("GET", `/files/${fileId}/download`);
const dl2 = await fetch(r.json.payload.url);
assert((await dl2.text()) === content2.toString(), "download serves latest version");

// 10. trash subtree + list trash + restore
r = await api("DELETE", `/files/${docsId}`);
assert(r.status === 200, "trash folder Docs");
r = await api("GET", `/files?parentId=${docsId}`);
assert(r.status === 404, "trashed folder not accessible");
r = await api("GET", "/files/trash");
assert(r.status === 200 && r.json.payload.length === 1 && r.json.payload[0].id === docsId, "trash lists only root Docs");
r = await api("POST", `/files/${docsId}/restore`);
assert(r.status === 200 && r.json.payload.id === docsId, "restore folder Docs");
r = await api("GET", `/files?parentId=${subId}`);
assert(r.status === 200 && r.json.payload.items.length === 1 && r.json.payload.items[0].version === 2, "nested file restored with content");

// 11. trash file + restore to root when parent still trashed
r = await api("DELETE", `/files/${fileId}`);
assert(r.status === 200, "trash file");
r = await api("DELETE", `/files/${docsId}`);
assert(r.status === 200, "trash parent folder after file");
r = await api("POST", `/files/${fileId}/restore`);
assert(r.status === 200 && r.json.payload.parentId === null, "restore file with trashed parent moves to root");
r = await api("POST", `/files/${docsId}/restore`);
assert(r.status === 200, "restore Docs again");

// 12. permanent delete: trash Docs (contains file? file was moved to root) + Sub; then permanent delete
r = await api("DELETE", `/files/${docsId}`);
assert(r.status === 200, "trash Docs");
r = await api("DELETE", `/files/${docsId}/permanent`);
assert(r.status === 200, "permanent delete Docs subtree");
r = await api("GET", "/files/trash");
assert(r.status === 200 && r.json.payload.length === 0, "trash empty after permanent delete");

// 12b. copy file + copy folder recursively
r = await api("POST", `/files/${fileId}/copy`, { parentId: null });
assert(
  r.status === 201 && r.json.payload.name === "renamed (2).txt" && r.json.payload.parentId === null,
  "copy file auto-suffixes name",
);
const copiedFileId = r.json.payload.id;
r = await api("GET", `/files/${copiedFileId}/download`);
const dlCopy = await fetch(r.json.payload.url);
assert(dlCopy.ok && (await dlCopy.text()) === content2.toString(), "copied file serves latest content");
r = await api("GET", `/files/${copiedFileId}/versions`);
assert(r.status === 200 && r.json.payload.length === 2, "copied file preserves versions");

r = await api("POST", "/files/folders", { name: "Project" });
const projectId = r.json.payload.id;
r = await api("POST", "/files/folders", { name: "Nested", parentId: projectId });
const nestedId = r.json.payload.id;
r = await api("POST", "/files/folders", { name: "Deep", parentId: nestedId });
const deepId = r.json.payload.id;
r = await api("POST", `/files/${copiedFileId}/copy`, { parentId: deepId });
assert(r.status === 201 && r.json.payload.parentId === deepId, "copy file into nested folder");
r = await api("POST", `/files/${projectId}/copy`, { parentId: null });
assert(r.status === 201 && r.json.payload.name === "Project (2)", "copy folder to root");
const projectCopyId = r.json.payload.id;
r = await api("GET", `/files?parentId=${projectCopyId}`);
const copiedNested = r.json.payload.items.find((i) => i.name === "Nested" && i.kind === "FOLDER");
assert(!!copiedNested, "copied folder contains Nested");
r = await api("GET", `/files?parentId=${copiedNested.id}`);
const copiedDeep = r.json.payload.items.find((i) => i.name === "Deep" && i.kind === "FOLDER");
assert(!!copiedDeep, "copied folder contains Deep");
r = await api("GET", `/files?parentId=${copiedDeep.id}`);
assert(r.json.payload.items.some((i) => i.name === "renamed (2).txt" && i.kind === "FILE"), "copied folder contains file");
r = await api("POST", `/files/${projectId}/copy`, { parentId: nestedId });
assert(r.status === 400 && r.json.errorCode === "INVALID_MOVE", "cannot copy folder into its descendant");

// 12c. profile: update name + change password
r = await api("PATCH", "/auth/profile", { name: "Smoke Renamed" });
assert(r.status === 200 && r.json.payload.name === "Smoke Renamed", "update profile name");
r = await api("GET", "/auth/me");
assert(r.status === 200 && r.json.payload.name === "Smoke Renamed", "me reflects new name");
r = await api("POST", "/auth/change-password", {
  currentPassword: "wrong-password",
  newPassword: "newsecret123",
});
assert(r.status === 400, "change password rejects wrong current password");
r = await api("POST", "/auth/change-password", {
  currentPassword: password,
  newPassword: "newsecret123",
});
assert(r.status === 200, "change password works");
r = await api("POST", "/auth/login", { email, password }, { auth: false, workspace: false });
assert(r.status === 401, "old password rejected after change");
r = await api(
  "POST",
  "/auth/login",
  { email, password: "newsecret123" },
  { auth: false, workspace: false },
);
assert(r.status === 200 && r.json.payload.token, "login with new password works");

// 13. refresh rotation + logout
r = await api("POST", "/auth/refresh", { refreshToken }, { auth: false, workspace: false });
assert(r.status === 200 && r.json.payload.token, "refresh returns new token");
const rotated = r.json.payload.refreshToken;
token = r.json.payload.token;
r = await api("POST", "/auth/refresh", { refreshToken }, { auth: false, workspace: false });
assert(r.status === 401, "re-use of rotated refresh token rejected");
r = await api("POST", "/auth/logout", { refreshToken: rotated }, { auth: false, workspace: false });
assert(r.status === 200, "logout ok");
r = await api("POST", "/auth/refresh", { refreshToken: rotated }, { auth: false, workspace: false });
assert(r.status === 401, "refresh after logout rejected");

// 14. invalid workspace access
r = await api("GET", "/files", undefined, { workspace: false });
assert(r.status === 403 && r.json.errorCode === "WORKSPACE_CONTEXT", "missing workspace header rejected");
r = await api("GET", "/files", undefined, { workspace: false });
const resBad = await fetch(`${BASE}/files`, { headers: { Authorization: `Bearer ${token}`, "X-Workspace-Id": randomUUID() } });
assert(resBad.status === 403, "unknown workspace rejected");

console.log("\nALL SMOKE TESTS PASSED", { secondWsId });
