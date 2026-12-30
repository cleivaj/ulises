import { randomUUID } from "node:crypto";

const BASE = (process.env.API_URL ?? "http://localhost:3001/api/v1").replace(/\/+$/, "");
const ts = Date.now();
const password = "supersecret123";

let failures = 0;
function assert(cond, msg) {
  if (!cond) {
    failures++;
    console.error(`FAIL - ${msg}`);
    throw new Error(`ASSERT FAILED: ${msg}`);
  }
  console.log(`ok - ${msg}`);
}

async function raw(method, path, { body, token, workspaceId, headers = {} } = {}) {
  const h = { ...headers };
  if (body !== undefined) h["Content-Type"] = "application/json";
  if (token) h.Authorization = `Bearer ${token}`;
  if (workspaceId) h["X-Workspace-Id"] = workspaceId;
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
  return { status: res.status, json, res, text };
}

async function register(name, email) {
  const r = await raw("POST", "/auth/register", {
    body: { name, email, password, workspaceName: `${name} WS` },
  });
  assert(r.status === 201 && r.json?.payload?.token, `register ${name}`);
  return {
    token: r.json.payload.token,
    refreshToken: r.json.payload.refreshToken,
    user: r.json.payload.user,
    email,
  };
}

async function uploadFile(user, ws, { name, content, mimeType, parentId = null }) {
  const size = Buffer.byteLength(content);
  const presign = await raw("POST", "/files/upload/presign", {
    token: user.token,
    workspaceId: ws,
    body: { name, mimeType, size, parentId },
  });
  assert(presign.status === 200, `presign ${name} (${presign.status}: ${JSON.stringify(presign.json)})`);
  const put = await fetch(presign.json.payload.uploadUrl, {
    method: "PUT",
    headers: presign.json.payload.headers,
    body: content,
  });
  assert(put.ok, `PUT ${name} -> ${put.status}`);
  const complete = await raw("POST", "/files/upload/complete", {
    token: user.token,
    workspaceId: ws,
    body: { uploadId: presign.json.payload.uploadId },
  });
  assert(complete.status === 200, `complete ${name}`);
  return complete.json.payload;
}

// ---------------- setup ----------------
const ownerEmail = `owner-${ts}@example.com`;
const memberEmail = `member-${ts}@example.com`;
const thirdEmail = `third-${ts}@example.com`;
const owner = await register("Owner", ownerEmail);
const member = await register("Member", memberEmail);
const third = await register("Third", thirdEmail);

let r = await raw("GET", "/workspaces", { token: owner.token });
assert(r.status === 200 && r.json.payload.length === 1, "owner lists own workspace");
const ws = r.json.payload[0].id;
assert(r.json.payload[0].role === "OWNER", "owner role OWNER");
assert(r.json.payload[0].quotaBytes === 10737418240, "workspace DTO includes quotaBytes (10 GiB)");

// ---------------- invitations & membership ----------------
r = await raw("POST", `/workspaces/${ws}/invitations`, {
  token: owner.token,
  workspaceId: ws,
  body: { email: memberEmail, role: "MEMBER" },
});
assert(r.status === 201 && r.json.payload.token && r.json.payload.url.includes("/invite/?token="), "owner invites member with link");
const inv1 = r.json.payload;
assert(inv1.status === "PENDING" && inv1.email === memberEmail && inv1.role === "MEMBER", "invitation dto fields");

r = await raw("GET", `/invitations/${inv1.token}`);
assert(r.status === 200 && r.json.payload.workspaceName === "Owner WS" && r.json.payload.inviterName === "Owner", "public invitation preview");
assert(r.json.payload.status === "PENDING", "invitation preview status PENDING");

r = await raw("POST", `/invitations/${inv1.token}/accept`, { token: member.token });
assert(r.status === 200 && r.json.payload.id === ws && r.json.payload.role === "MEMBER", "member accepts invitation");

r = await raw("POST", `/invitations/${inv1.token}/accept`, { token: member.token });
assert(r.status === 409 && r.json.errorCode === "INVITATION_INVALID", "accepted invitation cannot be reused");

r = await raw("GET", "/workspaces", { token: member.token });
assert(r.status === 200 && r.json.payload.some((w) => w.id === ws && w.role === "MEMBER"), "accepted workspace appears for member");

r = await raw("POST", `/workspaces/${ws}/invitations`, { token: owner.token, workspaceId: ws, body: { email: memberEmail } });
assert(r.status === 409 && r.json.errorCode === "ALREADY_MEMBER", "cannot invite existing member");

r = await raw("GET", `/invitations/${"z".repeat(32)}`);
assert(r.status === 404 && r.json.errorCode === "INVITATION_INVALID", "unknown invitation token 404");

// pending invite, list + revoke
r = await raw("POST", `/workspaces/${ws}/invitations`, {
  token: owner.token,
  workspaceId: ws,
  body: { email: `pending-${ts}@example.com`, role: "ADMIN" },
});
assert(r.status === 201, "invite pending user as ADMIN");
const invPending = r.json.payload;
r = await raw("GET", `/workspaces/${ws}/invitations`, { token: owner.token, workspaceId: ws });
assert(r.status === 200 && r.json.payload.some((i) => i.id === invPending.id && i.status === "PENDING"), "list open invitations");
assert(!("token" in r.json.payload[0]), "invitation token not exposed on list");
r = await raw("DELETE", `/workspaces/${ws}/invitations/${invPending.id}`, { token: owner.token, workspaceId: ws });
assert(r.status === 200, "revoke invitation");
r = await raw("GET", `/invitations/${invPending.token}`);
assert(r.status === 200 && r.json.payload.status === "REVOKED", "revoked invitation preview");
r = await raw("POST", `/invitations/${invPending.token}/accept`, { token: third.token });
assert(r.status === 409 && r.json.errorCode === "INVITATION_INVALID", "revoked invitation cannot be accepted");

// email mismatch
r = await raw("POST", `/workspaces/${ws}/invitations`, { token: owner.token, workspaceId: ws, body: { email: thirdEmail, role: "MEMBER" } });
assert(r.status === 201, "invite third user");
const inv3 = r.json.payload;
r = await raw("POST", `/invitations/${inv3.token}/accept`, { token: member.token });
assert(r.status === 403 && r.json.errorCode === "INVITATION_EMAIL_MISMATCH", "invitation email mismatch rejected");
r = await raw("POST", `/invitations/${inv3.token}/accept`, { token: third.token });
assert(r.status === 200 && r.json.payload.role === "MEMBER", "third user accepts own invite");

// members list
r = await raw("GET", `/workspaces/${ws}/members`, { token: member.token });
assert(r.status === 200 && r.json.payload.length === 3, "member lists 3 workspace members");
assert(r.json.payload.every((m) => m.userId && m.name && m.email && m.role && m.joinedAt), "member dto fields");
const ownerMember = r.json.payload.find((m) => m.email === ownerEmail);
const memberMember = r.json.payload.find((m) => m.email === memberEmail);
const thirdMember = r.json.payload.find((m) => m.email === thirdEmail);

// ---------------- RBAC & workspace settings ----------------
r = await raw("POST", `/workspaces/${ws}/invitations`, { token: member.token, workspaceId: ws, body: { email: "x@example.com" } });
assert(r.status === 403 && r.json.errorCode === "FORBIDDEN", "MEMBER cannot invite");
r = await raw("GET", `/workspaces/${ws}/invitations`, { token: member.token, workspaceId: ws });
assert(r.status === 403, "MEMBER cannot list invitations");
r = await raw("PATCH", `/workspaces/${ws}`, { token: member.token, workspaceId: ws, body: { name: "Hacked" } });
assert(r.status === 403, "MEMBER cannot rename workspace");
r = await raw("PATCH", `/workspaces/${ws}/members/${ownerMember.userId}`, { token: member.token, workspaceId: ws, body: { role: "MEMBER" } });
assert(r.status === 403, "MEMBER cannot change roles");

r = await raw("PATCH", `/workspaces/${ws}`, {
  token: owner.token,
  workspaceId: ws,
  body: { name: "Renamed WS", quotaBytes: 20 * 1024 * 1024 * 1024 },
});
assert(r.status === 200 && r.json.payload.name === "Renamed WS" && r.json.payload.quotaBytes === 20 * 1024 * 1024 * 1024, "OWNER renames workspace and changes quota");
r = await raw("PATCH", `/workspaces/${ws}`, { token: owner.token, workspaceId: ws, body: { quotaBytes: 1 } });
assert(r.status === 400, "quota below minimum rejected");
r = await raw("PATCH", `/workspaces/${ws}`, { token: owner.token, workspaceId: ws, body: {} });
assert(r.status === 400, "empty workspace update rejected");

// promote member -> ADMIN
r = await raw("PATCH", `/workspaces/${ws}/members/${memberMember.userId}`, { token: owner.token, workspaceId: ws, body: { role: "ADMIN" } });
assert(r.status === 200 && r.json.payload.role === "ADMIN", "OWNER promotes member to ADMIN");
r = await raw("PATCH", `/workspaces/${ws}`, { token: member.token, workspaceId: ws, body: { quotaBytes: 30 * 1024 * 1024 * 1024 } });
assert(r.status === 403, "ADMIN cannot change quota");
r = await raw("PATCH", `/workspaces/${ws}`, { token: member.token, workspaceId: ws, body: { name: "Renamed by Admin" } });
assert(r.status === 200 && r.json.payload.name === "Renamed by Admin", "ADMIN can rename workspace");
r = await raw("PATCH", `/workspaces/${ws}/members/${ownerMember.userId}`, { token: member.token, workspaceId: ws, body: { role: "MEMBER" } });
assert(r.status === 403, "ADMIN cannot change OWNER role");
r = await raw("DELETE", `/workspaces/${ws}/members/${ownerMember.userId}`, { token: member.token, workspaceId: ws });
assert(r.status === 403, "ADMIN cannot remove OWNER");
r = await raw("PATCH", `/workspaces/${ws}/members/${thirdMember.userId}`, { token: member.token, workspaceId: ws, body: { role: "ADMIN" } });
assert(r.status === 200 && r.json.payload.role === "ADMIN", "ADMIN can promote MEMBER to ADMIN");
r = await raw("DELETE", `/workspaces/${ws}/members/${thirdMember.userId}`, { token: member.token, workspaceId: ws });
assert(r.status === 403, "ADMIN cannot remove another ADMIN");
r = await raw("DELETE", `/workspaces/${ws}/members/${thirdMember.userId}`, { token: owner.token, workspaceId: ws });
assert(r.status === 200, "OWNER removes ADMIN");
r = await raw("GET", `/workspaces/${ws}/members`, { token: owner.token, workspaceId: ws });
assert(r.status === 200 && r.json.payload.length === 2, "members after removal = 2");

// last owner guards
r = await raw("PATCH", `/workspaces/${ws}/members/${ownerMember.userId}`, { token: owner.token, workspaceId: ws, body: { role: "ADMIN" } });
assert(r.status === 409 && r.json.errorCode === "LAST_OWNER", "cannot demote the last OWNER");
r = await raw("DELETE", `/workspaces/${ws}/members/${ownerMember.userId}`, { token: owner.token, workspaceId: ws });
assert(r.status === 409 && r.json.errorCode === "LAST_OWNER", "cannot remove the last OWNER");
// promote second owner, demote self, restore
r = await raw("PATCH", `/workspaces/${ws}/members/${memberMember.userId}`, { token: owner.token, workspaceId: ws, body: { role: "OWNER" } });
assert(r.status === 200 && r.json.payload.role === "OWNER", "OWNER promotes another OWNER");
r = await raw("PATCH", `/workspaces/${ws}/members/${ownerMember.userId}`, { token: owner.token, workspaceId: ws, body: { role: "ADMIN" } });
assert(r.status === 200 && r.json.payload.role === "ADMIN", "OWNER can demote self when another owner exists");
r = await raw("PATCH", `/workspaces/${ws}/members/${ownerMember.userId}`, { token: owner.token, workspaceId: ws, body: { role: "OWNER" } });
assert(r.status === 403, "former OWNER (now ADMIN) cannot re-promote self");
r = await raw("PATCH", `/workspaces/${ws}/members/${ownerMember.userId}`, { token: member.token, workspaceId: ws, body: { role: "OWNER" } });
assert(r.status === 200 && r.json.payload.role === "OWNER", "new OWNER restores original OWNER");
// invalid role
r = await raw("PATCH", `/workspaces/${ws}/members/${memberMember.userId}`, { token: owner.token, workspaceId: ws, body: { role: "GOD" } });
assert(r.status === 400, "invalid role rejected by validation");

// ---------------- files, preview, search, zip ----------------
r = await raw("POST", "/files/folders", { token: owner.token, workspaceId: ws, body: { name: "Docs" } });
assert(r.status === 201, "create folder Docs");
const docsId = r.json.payload.id;
r = await raw("POST", "/files/folders", { token: owner.token, workspaceId: ws, body: { name: "Sub", parentId: docsId } });
const subId = r.json.payload.id;
r = await raw("POST", "/files/folders", { token: owner.token, workspaceId: ws, body: { name: "Other" } });
const otherId = r.json.payload.id;

const report = await uploadFile(owner, ws, { name: "report.txt", content: "alpha report content", mimeType: "text/plain" });
const note = await uploadFile(owner, ws, { name: "note.md", content: "# note inside docs", mimeType: "text/markdown", parentId: docsId });
const deep = await uploadFile(owner, ws, { name: "deep.txt", content: "deep file content", mimeType: "text/plain", parentId: subId });
const otherFile = await uploadFile(owner, ws, { name: "other.txt", content: "not shared", mimeType: "text/plain", parentId: otherId });

// preview inline vs download attachment
r = await raw("GET", `/files/${report.id}/preview`, { token: owner.token, workspaceId: ws });
assert(r.status === 200 && r.json.payload.url && r.json.payload.fileName === "report.txt" && r.json.payload.mimeType === "text/plain", "preview returns inline url");
let fetched = await fetch(r.json.payload.url);
assert(fetched.status === 200 && (await fetched.text()) === "alpha report content", "preview url serves content");
assert((fetched.headers.get("content-disposition") ?? "").includes("inline"), "preview disposition is inline");
r = await raw("GET", `/files/${report.id}/download`, { token: owner.token, workspaceId: ws });
fetched = await fetch(r.json.payload.url);
assert(fetched.status === 200 && (fetched.headers.get("content-disposition") ?? "").includes("attachment"), "download disposition is attachment");
r = await raw("GET", `/files/${docsId}/preview`, { token: owner.token, workspaceId: ws });
assert(r.status === 400 && r.json.errorCode === "NOT_A_FILE", "preview on folder rejected");

// search
r = await raw("GET", "/files/search?q=deep", { token: owner.token, workspaceId: ws });
assert(r.status === 200 && r.json.payload.total === 1 && r.json.payload.items[0].id === deep.id && r.json.payload.limit === 50 && r.json.payload.offset === 0, "search returns paged result {items,total,limit,offset}");
r = await raw("GET", "/files/search?q=txt&sort=name&order=asc&limit=2&offset=0", { token: owner.token, workspaceId: ws });
assert(r.status === 200 && r.json.payload.total === 3 && r.json.payload.items.length === 2, "search sort=name asc limit=2 total=3");
assert(r.json.payload.items[0].name === "deep.txt" && r.json.payload.items[1].name === "other.txt", "search name asc order (page 1)");
r = await raw("GET", "/files/search?q=txt&sort=name&order=asc&limit=2&offset=2", { token: owner.token, workspaceId: ws });
assert(r.status === 200 && r.json.payload.items.length === 1 && r.json.payload.items[0].name === "report.txt", "search offset page 2");
r = await raw("GET", "/files/search?q=txt&sort=size&order=desc", { token: owner.token, workspaceId: ws });
assert(r.status === 200 && r.json.payload.items.length === 3, "search sort=size desc");
r = await raw("GET", "/files/search?q=o&kind=FOLDER", { token: owner.token, workspaceId: ws });
assert(r.status === 200 && r.json.payload.total === 2 && r.json.payload.items.every((i) => i.kind === "FOLDER"), "search kind=FOLDER filter");
r = await raw("GET", "/files/search?q=txt&sort=bogus", { token: owner.token, workspaceId: ws });
assert(r.status === 400, "invalid search sort rejected");
r = await raw("GET", "/files/search", { token: owner.token, workspaceId: ws });
assert(r.status === 400, "missing q rejected");

// zip folder
let zipRes = await fetch(`${BASE}/files/${docsId}/zip`, {
  headers: { Authorization: `Bearer ${owner.token}`, "X-Workspace-Id": ws },
});
assert(zipRes.status === 200 && zipRes.headers.get("content-type") === "application/zip", "folder zip returns application/zip");
assert((zipRes.headers.get("content-disposition") ?? "").includes("Docs.zip"), "zip has filename");
let zipBuf = Buffer.from(await zipRes.arrayBuffer());
assert(zipBuf[0] === 0x50 && zipBuf[1] === 0x4b, "zip has PK magic bytes");
r = await raw("GET", `/files/${report.id}/zip`, { token: owner.token, workspaceId: ws });
assert(r.status === 400, "zip on a file is rejected");

// ---------------- public share: file (no password) ----------------
r = await raw("POST", `/files/${report.id}/shares`, { token: owner.token, workspaceId: ws, body: {} });
assert(r.status === 201 && r.json.payload.token && r.json.payload.url.includes("/share/?t="), "create file share link");
const fileShare = r.json.payload;
assert(fileShare.protected === false && fileShare.kind === "FILE" && fileShare.accessCount === 0, "share dto fields");
assert(fileShare.expiresAt && new Date(fileShare.expiresAt).getTime() > Date.now() + 6 * 24 * 3600 * 1000, "default share expiry ~7 days");

r = await raw("GET", `/files/${report.id}/shares`, { token: owner.token, workspaceId: ws });
assert(r.status === 200 && r.json.payload.length === 1 && !("token" in r.json.payload[0]), "list shares hides token");

r = await raw("GET", `/public/shares/${fileShare.token}`);
assert(r.status === 200 && r.json.payload.name === "report.txt" && r.json.payload.kind === "FILE" && r.json.payload.requiresPassword === false, "public share meta");
r = await raw("GET", `/public/shares/${fileShare.token}/content`);
assert(r.status === 401 && r.json.errorCode === "SHARE_ACCESS_DENIED", "share content requires unlock token");
r = await raw("POST", `/public/shares/${fileShare.token}/unlock`, { body: {} });
assert(r.status === 200 && r.json.payload.accessToken && r.json.payload.share.name === "report.txt", "unlock unprotected share");
const fileAccess = r.json.payload.accessToken;
r = await raw("GET", `/public/shares/${fileShare.token}/content`, { headers: { "X-Share-Token": fileAccess } });
assert(r.status === 200 && r.json.payload.kind === "FILE" && r.json.payload.allowDownload === true && !("downloadUrl" in r.json.payload), "public content exposes download flags without presigned url");
r = await raw("GET", `/public/shares/${fileShare.token}/download`, { headers: { "X-Share-Token": fileAccess } });
assert(r.status === 200 && r.json.payload.fileName === "report.txt" && r.json.payload.url, "public download endpoint");
fetched = await fetch(r.json.payload.url);
assert(fetched.status === 200 && (await fetched.text()) === "alpha report content", "public download url serves file");
assert((fetched.headers.get("content-disposition") ?? "").includes("attachment"), "public download is attachment");
r = await raw("GET", `/public/shares/${fileShare.token}/zip`, { headers: { "X-Share-Token": fileAccess } });
assert(r.status === 400, "zip on file share rejected");
r = await raw("GET", `/public/shares/${"x".repeat(32)}`);
assert(r.status === 404 && r.json.errorCode === "SHARE_NOT_FOUND", "unknown share token 404");
r = await raw("GET", `/public/shares/short`);
assert(r.status === 400, "malformed share token rejected");

// listing shows accessCount incremented
r = await raw("GET", `/files/${report.id}/shares`, { token: owner.token, workspaceId: ws });
assert(r.status === 200 && r.json.payload[0].accessCount === 1 && r.json.payload[0].lastAccessedAt, "share access count tracked");

// sem partilha da pasta, outro membro do workspace não vê nem gere shares privados
r = await raw("GET", `/files/${report.id}/shares`, { token: member.token, workspaceId: ws });
assert(r.status === 404 && r.json.errorCode === "NOT_FOUND", "member without folder access cannot list shares");

// revoke
r = await raw("DELETE", `/files/${report.id}/shares/${fileShare.id}`, { token: owner.token, workspaceId: ws });
assert(r.status === 200, "revoke share link");
r = await raw("GET", `/public/shares/${fileShare.token}`);
assert(r.status === 404 && r.json.errorCode === "SHARE_NOT_FOUND", "revoked share is gone");
r = await raw("GET", `/public/shares/${fileShare.token}/content`, { headers: { "X-Share-Token": fileAccess } });
assert(r.status === 404, "revoked share content is gone even with old access token");
r = await raw("GET", `/files/${report.id}/shares`, { token: owner.token, workspaceId: ws });
assert(r.json.payload[0].revokedAt !== null, "revokedAt persisted");

// ---------------- public share: folder with password ----------------
r = await raw("POST", `/files/${docsId}/shares`, {
  token: owner.token,
  workspaceId: ws,
  body: { expiresInHours: 24, password: "s3cret" },
});
assert(r.status === 201 && r.json.payload.protected === true && r.json.payload.kind === "FOLDER", "create password-protected folder share");
const folderShare = r.json.payload;
r = await raw("POST", `/files/${docsId}/shares`, { token: owner.token, workspaceId: ws, body: { password: "abc" } });
assert(r.status === 400, "short share password rejected");
r = await raw("POST", `/files/${docsId}/shares`, { token: owner.token, workspaceId: ws, body: { expiresInHours: 0 } });
assert(r.status === 400, "invalid share expiry rejected");

r = await raw("GET", `/public/shares/${folderShare.token}`);
assert(r.status === 200 && r.json.payload.requiresPassword === true && r.json.payload.kind === "FOLDER", "folder share meta requires password");
r = await raw("POST", `/public/shares/${folderShare.token}/unlock`, { body: {} });
assert(r.status === 403 && r.json.errorCode === "SHARE_PASSWORD_REQUIRED", "unlock without password -> required");
r = await raw("POST", `/public/shares/${folderShare.token}/unlock`, { body: { password: "wrong" } });
assert(r.status === 403 && r.json.errorCode === "INVALID_SHARE_PASSWORD", "unlock wrong password rejected");
r = await raw("POST", `/public/shares/${folderShare.token}/unlock`, { body: { password: "s3cret" } });
assert(r.status === 200 && r.json.payload.accessToken, "unlock folder share with password");
const folderAccess = r.json.payload.accessToken;

r = await raw("GET", `/public/shares/${folderShare.token}/content`, { headers: { "X-Share-Token": folderAccess } });
assert(r.status === 200 && r.json.payload.kind === "FOLDER", "public folder content");
assert(r.json.payload.currentFolderId === docsId, "folder content starts at share root");
assert(r.json.payload.entries.some((e) => e.name === "note.md") && r.json.payload.entries.some((e) => e.name === "Sub"), "folder listing includes files and subfolders");
assert(r.json.payload.breadcrumbs.length === 1 && r.json.payload.breadcrumbs[0].id === null && r.json.payload.breadcrumbs[0].name === "Docs", "folder share breadcrumb root");
r = await raw("GET", `/public/shares/${folderShare.token}/content?parentId=${subId}`, { headers: { "X-Share-Token": folderAccess } });
assert(r.status === 200 && r.json.payload.currentFolderId === subId, "navigate to subfolder in public share");
assert(r.json.payload.entries.length === 1 && r.json.payload.entries[0].name === "deep.txt", "subfolder listing in public share");
assert(r.json.payload.breadcrumbs.length === 2 && r.json.payload.breadcrumbs[1].id === subId && r.json.payload.breadcrumbs[1].name === "Sub", "nested share breadcrumbs");
r = await raw("GET", `/public/shares/${folderShare.token}/content?parentId=${otherId}`, { headers: { "X-Share-Token": folderAccess } });
assert(r.status === 404, "folder outside share is not accessible");
r = await raw("GET", `/public/shares/${folderShare.token}/content?parentId=${otherFile.id}`, { headers: { "X-Share-Token": folderAccess } });
assert(r.status === 404, "file id as folder in public share rejected");
r = await raw("GET", `/public/shares/${folderShare.token}/content`, { headers: { "X-Share-Token": fileAccess } });
assert(r.status === 401 && r.json.errorCode === "SHARE_ACCESS_DENIED", "access token from another share rejected");

r = await raw("GET", `/public/shares/${folderShare.token}/download?entryId=${note.id}`, { headers: { "X-Share-Token": folderAccess } });
assert(r.status === 200 && r.json.payload.fileName === "note.md", "download a file inside shared folder");
fetched = await fetch(r.json.payload.url);
assert((await fetched.text()) === "# note inside docs", "shared nested file content matches");
r = await raw("GET", `/public/shares/${folderShare.token}/download?entryId=${otherFile.id}`, { headers: { "X-Share-Token": folderAccess } });
assert(r.status === 404, "download outside shared folder rejected");
r = await raw("GET", `/public/shares/${folderShare.token}/download`, { headers: { "X-Share-Token": folderAccess } });
assert(r.status === 400, "folder share download needs entryId");
r = await raw("GET", `/public/shares/${folderShare.token}/download?entryId=${docsId}`, { headers: { "X-Share-Token": folderAccess } });
assert(r.status === 400 && r.json.errorCode === "NOT_A_FILE", "download folder entry rejected");

zipRes = await fetch(`${BASE}/public/shares/${folderShare.token}/zip`, {
  headers: { "X-Share-Token": folderAccess },
});
assert(zipRes.status === 200 && zipRes.headers.get("content-type") === "application/zip", "public folder zip streams");
zipBuf = Buffer.from(await zipRes.arrayBuffer());
assert(zipBuf[0] === 0x50 && zipBuf[1] === 0x4b, "public zip PK magic");

// trashed entry hides share, restore brings it back
await raw("DELETE", `/files/${docsId}`, { token: owner.token, workspaceId: ws });
r = await raw("GET", `/public/shares/${folderShare.token}`);
assert(r.status === 404, "share of trashed folder is unavailable");
await raw("POST", `/files/${docsId}/restore`, { token: owner.token, workspaceId: ws });
r = await raw("GET", `/public/shares/${folderShare.token}/content`, { headers: { "X-Share-Token": folderAccess } });
assert(r.status === 200 && r.json.payload.kind === "FOLDER", "share works again after restore");

// expiry enforced
const { execSync } = await import("node:child_process");
const psqlCmd =
  process.env.SMOKE_PSQL_CMD ?? "docker exec ulises-postgres psql -U ulises -d ulises";
execSync(
  `${psqlCmd} -c "UPDATE \\"ShareLink\\" SET \\"expiresAt\\" = NOW() - INTERVAL '1 minute' WHERE id = '${folderShare.id}';"`,
  { stdio: "pipe" },
);
r = await raw("GET", `/public/shares/${folderShare.token}`);
assert(r.status === 404 && r.json.errorCode === "SHARE_NOT_FOUND", "expired share rejected");

// non-member cannot create shares in workspace
r = await raw("POST", `/files/${report.id}/shares`, { token: third.token, workspaceId: ws, body: {} });
assert(r.status === 403 && r.json.errorCode === "WORKSPACE_CONTEXT", "removed/non-member cannot create shares");

console.log("\nALL PHASE 1 SMOKE TESTS PASSED");
