import { randomUUID } from "node:crypto";

const BASE = (process.env.API_URL ?? "http://localhost:3001/api/v1").replace(/\/+$/, "");
const ts = Date.now();
const password = "supersecret123";

function assert(cond, msg) {
  if (!cond) {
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
  return { status: res.status, json, text };
}

async function register(name, email) {
  const r = await raw("POST", "/auth/register", {
    body: { name, email, password, workspaceName: `${name} WS` },
  });
  assert(r.status === 201 && r.json?.payload?.token, `register ${name}`);
  const ws = await raw("GET", "/workspaces", { token: r.json.payload.token });
  assert(ws.status === 200 && ws.json.payload.length === 1, `workspace for ${name}`);
  return {
    token: r.json.payload.token,
    user: r.json.payload.user,
    workspaceId: ws.json.payload[0].id,
  };
}

async function uploadFile(user, workspaceId, { name, content, parentId = null, token = user.token }) {
  const size = Buffer.byteLength(content);
  const presign = await raw("POST", "/files/upload/presign", {
    token,
    workspaceId,
    body: { name, mimeType: "text/plain", size, parentId },
  });
  assert(presign.status === 200, `presign ${name}`);
  const put = await fetch(presign.json.payload.uploadUrl, {
    method: "PUT",
    headers: presign.json.payload.headers,
    body: content,
  });
  assert(put.ok, `PUT ${name} -> ${put.status}`);
  const complete = await raw("POST", "/files/upload/complete", {
    token,
    workspaceId,
    body: { uploadId: presign.json.payload.uploadId },
  });
  assert(complete.status === 200, `complete ${name}`);
  return complete.json.payload;
}

const owner = await register("Owner", `owner-fs-${ts}@example.com`);
const member = await register("Member", `member-fs-${ts}@example.com`);
const outsider = await register("Outsider", `outsider-fs-${ts}@example.com`);

let r = await raw("POST", `/workspaces/${owner.workspaceId}/invitations`, {
  token: owner.token,
  workspaceId: owner.workspaceId,
  body: { email: member.user.email, role: "MEMBER" },
});
assert(r.status === 201, "owner invites member");
r = await raw("POST", `/invitations/${r.json.payload.token}/accept`, { token: member.token });
assert(r.status === 200, "member accepts invite");

const ws = owner.workspaceId;
r = await raw("POST", "/files/folders", {
  token: owner.token,
  workspaceId: ws,
  body: { name: "Team" },
});
assert(r.status === 201, "owner creates Team folder");
const teamId = r.json.payload.id;

r = await raw("POST", "/files/folders", {
  token: owner.token,
  workspaceId: ws,
  body: { name: "Sub", parentId: teamId },
});
assert(r.status === 201, "owner creates Sub folder");
const subId = r.json.payload.id;

r = await raw("POST", "/files/folders", {
  token: owner.token,
  workspaceId: ws,
  body: { name: "Private" },
});
assert(r.status === 201, "owner creates Private folder");
const privateId = r.json.payload.id;

const teamFile = await uploadFile(owner, ws, {
  name: "team.txt",
  content: "team secret " + ts,
  parentId: teamId,
});
const subFile = await uploadFile(owner, ws, {
  name: "sub.txt",
  content: "sub file " + ts,
  parentId: subId,
});
const privateFile = await uploadFile(owner, ws, {
  name: "private.txt",
  content: "private " + ts,
  parentId: privateId,
});

// Privado por omissão: o membro não vê nada do owner.
r = await raw("GET", "/files", { token: member.token, workspaceId: ws });
assert(r.status === 200 && r.json.payload.items.length === 0, "member root hides owner's private folders");
r = await raw("GET", `/files?parentId=${teamId}`, { token: member.token, workspaceId: ws });
assert(r.status === 404, "member cannot list private folder");
r = await raw("GET", `/files/${privateFile.id}/download`, { token: member.token, workspaceId: ws });
assert(r.status === 404, "member cannot download private file");
r = await raw("GET", `/files/search?q=team`, { token: member.token, workspaceId: ws });
assert(r.status === 200 && r.json.payload.total === 0, "member search hides private files");
r = await raw("GET", `/files/${teamId}/folder-shares`, { token: member.token, workspaceId: ws });
assert(r.status === 404, "member cannot list shares of private folder");

// Só o dono da árvore pode gerir partilhas.
r = await raw("POST", `/files/${teamId}/folder-shares`, {
  token: member.token,
  workspaceId: ws,
  body: { userId: member.user.id, role: "VIEWER" },
});
assert(r.status === 404, "member cannot create share on private folder");

r = await raw("POST", `/files/${privateFile.id}/folder-shares`, {
  token: owner.token,
  workspaceId: ws,
  body: { userId: member.user.id, role: "VIEWER" },
});
assert(r.status === 400 && r.json.errorCode === "NOT_A_FOLDER", "cannot share a file as folder");

r = await raw("POST", `/files/${teamId}/folder-shares`, {
  token: owner.token,
  workspaceId: ws,
  body: { userId: outsider.user.id, role: "VIEWER" },
});
assert(r.status === 400, "cannot share with user outside workspace");

// VIEWER
r = await raw("POST", `/files/${teamId}/folder-shares`, {
  token: owner.token,
  workspaceId: ws,
  body: { userId: member.user.id, role: "VIEWER" },
});
assert(r.status === 200 && r.json.payload.role === "VIEWER" && r.json.payload.userId === member.user.id, "owner shares Team with member as VIEWER");
r = await raw("GET", `/files/${teamId}/folder-shares`, { token: owner.token, workspaceId: ws });
assert(r.status === 200 && r.json.payload.length === 1 && r.json.payload[0].role === "VIEWER" && r.json.payload[0].name === "Member", "owner lists folder shares");

r = await raw("GET", "/files", { token: member.token, workspaceId: ws });
assert(r.status === 200 && r.json.payload.items.length === 1 && r.json.payload.items[0].id === teamId, "shared folder appears as member root");
assert(r.json.payload.items[0].accessRole === "VIEWER", "shared root accessRole VIEWER");
const ownerRoot = await raw("GET", "/files", { token: owner.token, workspaceId: ws });
assert(ownerRoot.json.payload.items.find((i) => i.id === teamId)?.sharedWithCount === 1, "owner sees sharedWithCount badge");

r = await raw("GET", `/files?parentId=${teamId}`, { token: member.token, workspaceId: ws });
assert(r.status === 200 && r.json.payload.accessRole === "VIEWER", "viewer can list shared folder");
assert(r.json.payload.items.some((i) => i.id === teamFile.id && i.accessRole === "VIEWER"), "viewer sees shared file with accessRole");
assert(r.json.payload.items.some((i) => i.id === subId && i.accessRole === "VIEWER"), "viewer sees shared subfolder");
assert(r.json.payload.breadcrumbs.length === 2 && r.json.payload.breadcrumbs[1].id === teamId, "shared folder breadcrumbs start at shared root");

r = await raw("GET", `/files/${teamFile.id}/download`, { token: member.token, workspaceId: ws });
assert(r.status === 200 && r.json.payload.url, "viewer downloads shared file");
let fetched = await fetch(r.json.payload.url);
assert(fetched.ok && (await fetched.text()).startsWith("team secret"), "shared download content matches");
r = await raw("GET", `/files/${teamFile.id}/preview`, { token: member.token, workspaceId: ws });
assert(r.status === 200, "viewer previews shared file");
r = await raw("GET", `/files/${teamFile.id}/content`, { token: member.token, workspaceId: ws });
assert(r.status === 200 && r.text.startsWith("team secret"), "viewer reads shared file content");
r = await raw("GET", `/files/${teamId}/zip`, { token: member.token, workspaceId: ws });
assert(r.status === 200, "viewer downloads shared folder ZIP");
r = await raw("GET", `/files/search?q=team.txt`, { token: member.token, workspaceId: ws });
assert(r.status === 200 && r.json.payload.total === 1 && r.json.payload.items[0].accessRole === "VIEWER", "search shows shared files with Viewer role");
r = await raw("GET", `/files/search?q=private`, { token: member.token, workspaceId: ws });
assert(r.status === 200 && r.json.payload.total === 0, "search still hides other private folders");

// VIEWER não pode mutar nem gerir partilhas.
r = await raw("POST", "/files/folders", { token: member.token, workspaceId: ws, body: { name: "Nope", parentId: teamId } });
assert(r.status === 403 && r.json.errorCode === "FORBIDDEN", "viewer cannot create folder");
r = await raw("POST", "/files/upload/presign", {
  token: member.token,
  workspaceId: ws,
  body: { name: "nope.txt", mimeType: "text/plain", size: 4, parentId: teamId },
});
assert(r.status === 403, "viewer cannot upload into shared folder");
r = await raw("PATCH", `/files/${teamFile.id}`, { token: member.token, workspaceId: ws, body: { name: "hacked.txt" } });
assert(r.status === 403, "viewer cannot rename shared file");
r = await raw("DELETE", `/files/${teamFile.id}`, { token: member.token, workspaceId: ws });
assert(r.status === 403, "viewer cannot trash shared file");
r = await raw("POST", `/files/${teamId}/shares`, { token: member.token, workspaceId: ws, body: {} });
assert(r.status === 403, "viewer cannot create public share link");
r = await raw("GET", `/files/${teamId}/folder-shares`, { token: member.token, workspaceId: ws });
assert(r.status === 403, "viewer cannot list folder members");
r = await raw("POST", `/files/${subId}/folder-shares`, {
  token: member.token,
  workspaceId: ws,
  body: { userId: member.user.id, role: "EDITOR" },
});
assert(r.status === 403, "viewer cannot manage nested folder shares");

// EDITOR
r = await raw("POST", `/files/${teamId}/folder-shares`, {
  token: owner.token,
  workspaceId: ws,
  body: { userId: member.user.id, role: "EDITOR" },
});
assert(r.status === 200 && r.json.payload.role === "EDITOR", "owner upgrades member to EDITOR");
r = await raw("GET", `/files?parentId=${teamId}`, { token: member.token, workspaceId: ws });
assert(r.status === 200 && r.json.payload.accessRole === "EDITOR", "editor sees Editor role");

r = await raw("POST", "/files/folders", { token: member.token, workspaceId: ws, body: { name: "FromMember", parentId: teamId } });
assert(r.status === 201 && r.json.payload.accessRole === "EDITOR", "editor creates subfolder in shared folder");
r = await raw("PATCH", `/files/${teamFile.id}`, { token: member.token, workspaceId: ws, body: { name: "team-renamed.txt" } });
assert(r.status === 200 && r.json.payload.name === "team-renamed.txt", "editor renames shared file");
const memberFile = await uploadFile(member, ws, { name: "member.txt", content: "from member " + ts, parentId: teamId, token: member.token });
assert(memberFile.name === "member.txt", "editor uploads file into shared folder");
r = await raw("GET", `/files/${memberFile.id}/versions`, { token: owner.token, workspaceId: ws });
assert(r.status === 200, "owner sees member-uploaded file");
r = await raw("POST", `/files/${teamId}/folder-shares`, {
  token: member.token,
  workspaceId: ws,
  body: { userId: member.user.id, role: "EDITOR" },
});
assert(r.status === 403, "editor cannot manage folder shares");

// Revogar: desaparece da raiz e deixa de conseguir aceder.
r = await raw("DELETE", `/files/${teamId}/folder-shares/${member.user.id}`, { token: owner.token, workspaceId: ws });
assert(r.status === 200, "owner removes member's folder access");
r = await raw("GET", `/files?parentId=${teamId}`, { token: member.token, workspaceId: ws });
assert(r.status === 404, "revoked member cannot list shared folder");
r = await raw("GET", `/files/${teamFile.id}/download`, { token: member.token, workspaceId: ws });
assert(r.status === 404, "revoked member cannot download file");
r = await raw("GET", "/files", { token: member.token, workspaceId: ws });
assert(r.status === 200 && r.json.payload.items.length === 0, "revoked shared folder disappears from root");
r = await raw("GET", `/files/search?q=team.txt`, { token: member.token, workspaceId: ws });
assert(r.status === 200 && r.json.payload.total === 0, "revoked files disappear from search");

// Partilhar uma subpasta privada aninhada: aparece como raiz partilhada, sem expor o pai.
r = await raw("POST", `/files/${subId}/folder-shares`, {
  token: owner.token,
  workspaceId: ws,
  body: { userId: member.user.id, role: "VIEWER" },
});
assert(r.status === 200, "owner shares private nested subfolder");
r = await raw("GET", "/files", { token: member.token, workspaceId: ws });
assert(r.status === 200 && r.json.payload.items.length === 1 && r.json.payload.items[0].id === subId, "nested shared folder appears at root without parent");
r = await raw("GET", `/files?parentId=${subId}`, { token: member.token, workspaceId: ws });
assert(r.status === 200 && r.json.payload.breadcrumbs.length === 2 && r.json.payload.breadcrumbs[1].id === subId, "nested shared breadcrumbs do not expose private ancestors");
assert(r.json.payload.items.some((i) => i.id === subFile.id), "nested shared folder shows its contents");
r = await raw("GET", `/files?parentId=${teamId}`, { token: member.token, workspaceId: ws });
assert(r.status === 404, "nested share does not grant access to private parent");

// Remover membro do workspace limpa as partilhas.
r = await raw("DELETE", `/workspaces/${ws}/members/${member.user.id}`, { token: owner.token, workspaceId: ws });
assert(r.status === 200, "owner removes member from workspace");
r = await raw("GET", "/files", { token: member.token, workspaceId: ws });
assert(r.status === 403 && r.json.errorCode === "WORKSPACE_CONTEXT", "removed member loses workspace context");

console.log("\nALL FOLDER SHARES SMOKE TESTS PASSED");
