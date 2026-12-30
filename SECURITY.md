# Security

This document describes the security model of Ulises / Olimpo as of Phase 1, the
controls that are implemented and verified, known limitations, and a deployment checklist.

## Authentication & sessions

- Passwords are hashed with **bcrypt** (cost 12) and never returned by the API.
- Access tokens are **JWT HS256** (`JWT_SECRET`), valid for **15 minutes**; refresh tokens
  are opaque `${sessionId}.${secret}` values stored only as **SHA-256 hashes**, valid for
  **7 days** and rotated on every refresh. Reusing an already-rotated refresh token revokes
  the whole session (reuse detection).
- Login compares against a dummy bcrypt hash when the email does not exist to reduce
  timing-based user enumeration; login errors are always `INVALID_CREDENTIALS`.
- Registration auto-creates a personal workspace with an `OWNER` membership inside one
  transaction. In production (`REGISTRATION_ENABLED=false`) open registration is
  disabled: an account can only be created with a valid `inviteToken` issued by an
  authenticated workspace OWNER/ADMIN for that exact email; otherwise `403
  REGISTRATION_DISABLED`.
- Logout deactivates the session for the provided refresh token.

## Authorization & tenant isolation

- Workspace roles `OWNER` / `ADMIN` / `MEMBER` are enforced by a single policy shared by
  API and web (`@ulises/shared`), including a **last-OWNER guard** (`409 LAST_OWNER`) and
  restrictions on what ADMINs can do to other ADMINs/OWNERs.
- `requireWorkspace` verifies membership on every workspace-scoped request and opens an
  `AsyncLocalStorage` tenant context. A Prisma client extension injects `workspaceId` into
  queries for all tenant-scoped models (`WorkspaceMember`, `Blob`, `FileEntry`,
  `UploadSession`, `ShareLink`, `ShareAccessLog`, `FolderShare`, `WorkspaceInvitation`),
  so use cases cannot accidentally read another workspace's data. Unique lookups are
  followed by explicit membership/ownership checks.
- **Folder-level workspace ACLs** (`FolderShare`): every root tree is private to its
  creator; workspace roles (`OWNER`/`ADMIN`/`MEMBER`) do **not** bypass folder privacy.
  An owner can grant `VIEWER` or `EDITOR` on a folder to specific workspace members;
  the role applies to the whole subtree. Effective access is computed by walking the
  ancestor chain (OWNER of root, else highest share along the chain) and enforced in
  listings, search, trash, uploads/versions, downloads/previews/thumbnails/ZIP,
  rename/move/copy/trash/restore, public share-link management and folder-share
  management. Missing access on private entries returns `404 NOT_FOUND` to avoid
  leaking existence; an accessible VIEWER attempting a mutation gets `403 FORBIDDEN`.
- Upload sessions are bound to the user who created them; status, part presign, complete
  and abort return `404 UPLOAD_NOT_FOUND` for other users and other workspaces.
- Share links created under `/files/:id/...` require workspace membership; public access is
  only via unguessable 24-byte base64url tokens (stored as SHA-256 hashes).

## Share links (public capability URLs)

- Raw share/invite tokens are returned **once** at creation and never listed again.
- Optional passwords are bcrypt-hashed. Unlocking returns a 30-minute JWT with its own
  audience (`ulises:share`), distinct from user access tokens; user tokens are rejected as
  share tokens and vice versa.
- Every content/download/ZIP request re-resolves the share: revoked, expired or
  trashed-entry shares return `404 SHARE_NOT_FOUND`; missing/mismatched access tokens
  return `401 SHARE_ACCESS_DENIED`.
- Folder shares are scoped to the shared subtree (`isSelfOrDescendant` on every
  `parentId`/`entryId`); entries outside the root are never exposed.
- `allowDownload: false` turns folder links view-only (`403 SHARE_DOWNLOAD_DISABLED`).
  `maxDownloads` is enforced with an atomic conditional increment (`410
  SHARE_DOWNLOAD_LIMIT_REACHED`); ZIP counts as one download. File-share content never
  embeds a presigned URL, so every file download is counted and audited.
- Audit trail (`ShareAccessLog`): unlock attempts (including failures), views, file
  downloads and ZIP downloads with IP/user agent, readable only by users with EDITOR or
  OWNER access to the shared entry via `/files/:id/shares/:shareId/events`. Audit logging is best-effort (never blocks access)
  and purged after `AUDIT_RETENTION_DAYS` (default 90).

## Storage (Ítaca: MinIO / Cloudflare R2)

- Buckets are private; clients only receive short-lived presigned URLs (15 min upload part
  / 10 min download/preview) with `HeadObject`/`ListParts` verification.
- Uploads are validated for size limits, sibling name collisions, quota, and (multipart)
  part count/exact part sizes before `CompleteMultipartUpload`.
- File names are validated (no `/`, `\`, control characters, `.`/`..`, length ≤ 255) and
  `Content-Disposition` values are sanitized against header injection.
- Optional client SHA-256 dedupe is scoped to the workspace (`UNIQUE(workspaceId, sha256)`);
  dedupe never leaks content across workspaces.
- Folder ZIP downloads stream files one at a time; entry paths are built from validated
  names (no traversal).
- Object storage CORS should allow only the web/mobile origins and the `PUT/GET/HEAD`
  methods needed; never make the bucket public.

## Rate limiting & abuse controls

- Rate limits per IP (fixed window) with `RateLimit-*` headers, `Retry-After` and
  `429 RATE_LIMITED`: register+login 60/15 min, refresh 120/15 min, share unlock 20/15 min,
  public share routes 2000/15 min, upload endpoints (presign/parts/complete/abort)
  600/15 min.
- When `RATE_LIMIT_REDIS_URL` is set, counters live in Redis using an atomic Lua
  `INCR`+`PEXPIRE` script, suitable for multiple API instances. If Redis is unavailable the
  limiter logs a warning and falls back to in-memory counters (availability over strict
  limiting). Without the variable, counters are in-process only.
- Work is bounded where expensive: thumbnails only for raster images/PDF/video (with
  source-size caps, timeouts and 3 attempts), ZIP streaming with one open storage stream,
  JSON body limit 1 MB, upload multipart parts batched.

## Input validation & HTTP hardening

- All request bodies, params and query strings are validated with Zod; errors return `400`
  with field details. Malformed JSON returns `400 INVALID_BODY`; bodies over the limit
  return `413 PAYLOAD_TOO_LARGE`.
- `helmet()` sets baseline security headers on API responses; `x-powered-by` is disabled.
- CORS: reflects the request origin by default (dev/Capacitor), or restricts to the
  comma-separated `CORS_ORIGINS` allowlist when set. `credentials` is disabled because
  authentication is Bearer-token based.
- Internal errors return a generic `500` envelope; details and stacks are logged, not sent
  to clients. Domain errors expose stable `errorCode` values.
- Tenant-scoped queries always combine `where` with the authenticated context; public
  routes re-check tokens and share state on every request.
- Environment variables are validated at boot (`validateEnv`); secrets are read from env
  and not committed (`.env*` gitignored, examples only).

## Known limitations / trade-offs

- **Token storage in web/mobile**: access and refresh tokens live in `localStorage`
  (needed for static export / Capacitor without a cookie domain). XSS would be able to read
  them; keep dependencies updated and consider `HttpOnly` cookies once web and API share an
  origin, or a stricter CSP on the static host.
- **Rate limiting is fixed-window** (not sliding-window/token-bucket) and keyed by client
  IP; behind a reverse proxy `trust proxy 1` must be configured correctly. In-memory
  fallback is per instance.
- **No malware/virus scanning** of uploaded files, and no content inspection beyond MIME
  handling for thumbnails/previews. Do not serve user files inline from the app origin
  (downloads use attachment disposition; previews use presigned storage URLs).
- **Invitations**: tokens are bearer links sent manually (email delivery is Phase 3).
- **Audit coverage**: only share-link access is audited, not general workspace activity.
  Audit retention deletion is not archived.
- **Dependencies**: run `npm audit` regularly; no automated dependency update bot yet.
- **Web hosting headers**: static hosting should add CSP, HSTS, `X-Content-Type-Options`,
  frame-ancestors, etc. (hosting phase).
- **Mobile/Capacitor**: WebView uses the same web bundle; do not enable cleartext traffic
  in release builds.

## Production deployment checklist

1. Set a long random `JWT_SECRET` (e.g., `openssl rand -base64 48`); rotate on incident.
2. Set `DATABASE_URL` to a managed Postgres with TLS and backups; run
   `prisma migrate deploy` on release.
3. Configure `STORAGE_*` for Cloudflare R2 (`STORAGE_FORCE_PATH_STYLE=false`,
   `STORAGE_REGION=auto`); keep the bucket private. Configure bucket CORS for the exact
   web/mobile origins (`PUT/GET/HEAD`, headers `Content-Type`; expose `ETag` optional since
   part ETags are read server-side) and a lifecycle rule to abort incomplete multipart
   uploads after ~1 day.
4. Set `FRONT_URL` to the public web origin and `CORS_ORIGINS` to the exact allowed origins
   (web + `capacitor://localhost` + `https://localhost` if mobile is shipped).
5. Set `RATE_LIMIT_REDIS_URL` (managed Redis with auth/TLS); for multiple API instances,
   disable in-process background work (`THUMBNAIL_WORKER_ENABLED=false`,
   `MAINTENANCE_ENABLED=false`) and run one or more dedicated `node dist/worker.js`
   processes.
6. Install runtime media tools on API/worker images: `ffmpeg` (video thumbnails) and
   `poppler-utils` (PDF thumbnails), plus `sharp` native dependencies (bundled prebuilt).
7. Run the API/worker as a non-root user in containers; terminate TLS at a reverse proxy
   and keep `app.set("trust proxy", 1)` consistent with your proxy hops.
8. Set `AUDIT_RETENTION_DAYS` / `UPLOAD_SESSION_RETENTION_DAYS` to your policy; monitor
   worker logs and storage usage.
9. Serve the static web build (`apps/web/out`) over HTTPS with security headers (CSP,
   HSTS, frame-ancestors) and cache immutable `_next/static` assets; never expose `.env`.
10. Run `npm run build`, `npm test`, `npm run typecheck`, and `npm run smoke` against a
    staging environment before promoting.

## Reporting a vulnerability

Please report suspected vulnerabilities privately to the project maintainer (add a
security contact email before public launch) rather than opening a public issue. Include
affected endpoint, reproduction steps and impact; expect an acknowledgement and a fix
timeline based on severity.
