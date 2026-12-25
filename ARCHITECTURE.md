# Architecture

Ulises is a multi-tenant personal cloud. The repository is a monorepo with a strict split
between clients (Ulises), the backend platform (Olimpo) and the object-storage layer (Ítaca).

```
┌────────────────────────────┐   ┌────────────────────────────┐
│  apps/web (Next static)    │   │  apps/mobile (Capacitor)   │
│  React 19 + Tailwind 4     │   │  same web bundle, WebView  │
└─────────────┬──────────────┘   └─────────────┬──────────────┘
              │  HTTPS / JSON (Bearer + X-Workspace-Id)
              ▼                                ▼
┌────────────────────────────────────────────────────────────┐
│  apps/api — Olimpo (Express 5 + TypeScript, DDD)           │
│  Auth · Workspace/Members/Invites · Filesystem/Shares · PG │
└──────────────┬─────────────────────────────┬───────────────┘
               │ Prisma                      │ S3 API (presign, HeadObject, delete)
               ▼                             ▼
        PostgreSQL 16                Ítaca: MinIO (dev) / Cloudflare R2 (prod)
```

## Why this shape

- **One frontend, three targets.** `apps/web` exports a static SPA/PWA (`out/`) that is
  served from any CDN for the web and copied into the Capacitor shell for mobile. A Tauri
  desktop shell can wrap the same `out/` later. No UI is duplicated.
- **Backend in TypeScript with DDD.** The API mirrors the layering used in `omni`
  (`domain` / `application` / `infrastructure` / `presentation`). Rust remains an option
  for future CPU-heavy workers (thumbnailing, scanning, transcoding), not for CRUD.
- **Storage is S3-compatible, never local disk.** One driver (AWS SDK v3) targets MinIO in
  development and Cloudflare R2 in production by changing env vars only. File bytes never
  transit the API: clients upload/download directly via short-lived presigned URLs.
- **Multi-tenancy from day 1.** Every file-tree table carries `workspaceId`; isolation is
  enforced at the data-access layer, not left to individual use cases.

## API modules

```
apps/api/src/
├── config/                 env parsing (Zod), CORS options
├── lib/prisma.ts           PrismaClient + pg adapter + tenant extension
├── shared/
│   ├── container/          tsyringe tokens, module containers, composition root
│   ├── context/            AsyncLocalStorage tenant + transaction context
│   ├── errors/             AppError hierarchy → HTTP error envelope
│   ├── middleware/         authenticate, requireWorkspace, validate, errorHandler
│   ├── prisma/             withTransaction helper
│   └── routes/             mounts all module routers under /api/v1
├── modules/
│   ├── User/               account entity + repository
│   ├── Auth/               register, login, refresh rotation, logout, me
│   ├── Workspace/          workspaces, members, roles, invitations, quota
│   └── Filesystem/         folders, files, blobs, versions, uploads, trash,
│                           quota, previews, ZIP, share links (auth + public)
└── __tests__/              HTTP smoke tests with mocked wiring
```

Each module follows the same four layers:

| Layer | Contents | Knows about |
| --- | --- | --- |
| `domain` | Entities, value rules, repository interfaces, domain errors, pure utils | Nothing external |
| `application` | Use cases, DTOs, validation-aware orchestration | Domain interfaces only |
| `infrastructure` | Prisma repository implementations, S3 storage service, password/hash services | Prisma, AWS SDK, bcrypt |
| `presentation` | Controllers, Express routers, Zod request schemas | Use cases + HTTP |

`tsyringe` resolves repositories/services through tokens defined in `shared/container/tokens`
and registered in module containers. `controllers.ts` calls `setupContainer()` at module
load so routers can resolve controllers when imported. Decorators require
`experimentalDecorators` **and** `emitDecoratorMetadata` (the dev script runs
`ts-node --transpile-only`, which still emits metadata because it is a compiler option).

## Request lifecycle

```
HTTP request
  → helmet / cors / compression / json
  → router (/api/v1/...)
  → authenticate           verifies JWT, loads user id into req
  → requireWorkspace       resolves workspace context (see below)
  → validate(schema)       Zod parse of params/query/body
  → controller             maps HTTP → use case input
  → use case               authorization + business rules, inside tenant context
  → repository (Prisma)    tenant extension injects workspaceId
  → controller             { message, payload }
  → errorHandler           AppError / ZodError / unexpected → error envelope
```

### Envelopes

- Success: `{ "message": string | null, "payload": T }`
- Error: `{ "message": string, "errorCode": string, "ok": false }`
- Zod validation (HTTP 400): `{ "message": "Validation failed", "errors": "...", "details": [{ field, message, code }], "ok": false }`

## Multi-tenant isolation

1. `authenticate` validates the 15-minute JWT access token and attaches the user.
2. `requireWorkspace` resolves the active workspace from, in priority order:
   `:workspaceId` route param → `X-Workspace-Id` header → `?workspaceId` query.
3. It verifies the user has a `WorkspaceMember` row and stores
   `{ userId, workspaceId, role }` in an `AsyncLocalStorage` context.
4. A Prisma `$extends` query hook reads that context and automatically adds
   `where.workspaceId` / `data.workspaceId` for the tenant-scoped models:
   `WorkspaceMember`, `Blob`, `FileEntry`, `UploadSession`, `ShareLink`,
   `WorkspaceInvitation`. Public share/invitation endpoints deliberately run without
   tenant context and re-validate the bearer token, expiry, revocation and subtree
   membership manually.
5. `withTransaction()` runs a unit of work in an interactive transaction and swaps the
   context into a transaction-scoped client, so every query inside the callback shares the
   transaction **and** the tenant filter.

Missing or invalid membership returns `403 WORKSPACE_CONTEXT`.

## Data model

```
User ─┬─< Session
      ├─< WorkspaceMember >─ Workspace ─┬─< Blob ─< FileVersion
      └─< FileEntry (owner)             ├─< FileEntry
                                        └─< UploadSession

FileEntry (self-referencing tree: parentId → children)
  kind: FILE | FOLDER
  name, mimeType, size, version, deletedAt
  blobId → current Blob (files only)

Blob
  storageKey (unique object key in the bucket)
  sha256 (nullable; UNIQUE(workspaceId, sha256) enables optional client-side dedupe)
  size, mimeType
  thumbnailStatus (NONE | PENDING | PROCESSING | READY | FAILED)
  thumbnailKey, thumbnailMimeType, thumbnailWidth, thumbnailHeight
  thumbnailAttempts, thumbnailError, thumbnailUpdatedAt

FileVersion
  (fileId, version) unique
  blobId, createdBy, createdAt

ShareLink (capability for public read access to a FileEntry)
  entryId → FileEntry (cascade), tokenHash unique (SHA-256 of raw token)
  passwordHash nullable (bcrypt), expiresAt nullable (null = never)
  revokedAt nullable, accessCount, lastAccessedAt, createdBy, createdAt
  allowDownload (default true), maxDownloads nullable, downloadCount (default 0)

ShareAccessLog (audit trail per share)
  shareId → ShareLink (cascade), workspaceId, action
  (UNLOCK | UNLOCK_FAILED | VIEW | DOWNLOAD | ZIP)
  entryId nullable, ipAddress nullable, userAgent nullable, createdAt

WorkspaceInvitation
  workspaceId, email (lowercased), role, tokenHash unique
  invitedBy, expiresAt (7 days), acceptedAt/acceptedBy, revokedAt, createdAt
```

Key rules:

- **Folders and files share `FileEntry`**, so rename/move/trash/restore/search treat the
  tree uniformly. Sibling name collisions are rejected case-insensitively within the same
  parent and kind.
- **Moving/renaming** validates cycles (a folder cannot move into its own subtree) and
  destination collisions.
- **Trash** is a `deletedAt` timestamp applied to the whole active subtree in one
  timestamp so restore can recover exactly that set; items whose parent is not trashed are
  the trash "roots". Restoring under a still-trashed parent re-roots the item at workspace
  root.
- **Versions**: every upload to an existing file appends a `FileVersion` (monotonic
  `version`), repoints `FileEntry.blobId`, and keeps old blobs. `GET /files/:id/versions`
  lists them; download always serves the current version.
- **Quota**: `Workspace.quotaBytes` defaults to 10 GiB. Usage counts every `FILE` entry
  (including trashed ones, because their blobs still occupy storage until permanent
  delete). Presign checks projected usage before issuing an upload URL.
- **Permanent delete** removes the trashed subtree and deletes blobs that are no longer
  referenced by any `FileEntry` or `FileVersion`, first in storage then in the database.
- **Upload sessions** are `SINGLE` (one presigned PUT, expires after 15 minutes) or
  `MULTIPART` for files above 8 MiB (S3 multipart upload: `multipartUploadId`, 8 MiB
  `partSize`, `totalParts`, 24-hour expiry). Completion verifies the object exists via
  `HeadObject` and checks its real size matches the declared size. Parts are tracked by
  the storage service (`ListParts`), not in the database: the API validates every part's
  presence and size before calling `CompleteMultipartUpload`. A failed completion leaves
  the session pending so the client can upload missing parts and retry; abort cancels the
  session and aborts the storage multipart upload.
- **Share links** are active while `revokedAt` is null and `expiresAt` is in the future
  (or null). A share hides automatically when its entry is trashed and works again after
  restore; deleting the entry cascades the shares. Access count/last access are updated on
  successful unlock.
- **Invitations**: only one pending invitation per email/workspace (creating a new one
  revokes older pending ones). Acceptance requires the signed-in user's email to match and
  is idempotent for existing members. Tokens expire after 7 days and are single-use.

## Storage flow (Ítaca)

### Upload (new file or new version)

```
Client                          Olimpo API                       Storage (R2/MinIO)
  │ POST /files/upload/presign     │                                   │
  │ {name,mimeType,size,parentId}  │                                   │
  │───────────────────────────────>│ validates parent/quotas/collision │
  │                                │ creates UploadSession + presigned PUT
  │<──── {uploadId, uploadUrl, headers}                                │
  │ PUT uploadUrl (exact headers)                                      │
  │───────────────────────────────────────────────────────────────────>│
  │ POST /files/upload/complete {uploadId, sha256?}                    │
  │───────────────────────────────>│ HeadObject verifies key + size     │
  │                                │ optional dedupe by sha256          │
  │                                │ transaction: Blob + FileEntry/Version
  │<──── FileEntryDTO              │                                   │
```

`fileId` on `/files/upload/presign` switches the flow to "new version of this file".
The `PUT` is signed with the client-declared `Content-Type`; the browser must send the
headers returned by the presign response verbatim.

### Multipart uploads (large files)

```
Client                              Olimpo API                    Storage (R2/MinIO)
  │ POST /files/upload/presign        │                                 │
  │ {name,mimeType,size,parentId}     │ size > 8 MiB -> MULTIPART       │
  │──────────────────────────────────>│ CreateMultipartUpload           │
  │<──── {uploadId, mode, partSize, totalParts, expiresAt}              │
  │ POST /files/upload/:id/parts/presign {partNumbers:[1..50]}         │
  │──────────────────────────────────>│ presign UploadPart URLs         │
  │<──── [{partNumber, url, headers}] │                                 │
  │ PUT part 1, part 2, ... (file.slice)                                │
  │───────────────────────────────────────────────────────────────────>│
  │ GET /files/upload/:id (optional: resume)                            │
  │<──── {status, uploadedParts:[...]}                                  │
  │ POST /files/upload/complete {uploadId, sha256?}                     │
  │──────────────────────────────────>│ ListParts + validate count/sizes│
  │                                   │ CompleteMultipartUpload         │
  │                                   │ HeadObject + commit blob/entry/version
  │<──── FileEntryDTO                 │                                 │
```

- The client never handles ETags: the server lists parts with S3 `ListParts`, which
  validates presence and sizes (every part except the last must equal `partSize`; the
  last must equal the remainder). This keeps storage CORS minimal (no `ETag` exposure).
- Part URLs are short-lived (15 min) and requested in batches of up to 50; the multipart
  session itself lives 24 hours. `DELETE /files/upload/:uploadId` aborts the storage
  multipart upload and marks the session `CANCELLED`.
- The web explorer uploads parts sequentially in batches of 10 presigned URLs, computes
  progress from uploaded parts, supports Pause/Resume, Cancel (aborts the session) and
  Retry. On retry it reconciles `uploadedParts` with `GET /files/upload/:uploadId` and
  continues from the missing parts; if the session has expired/disappeared it starts a new
  one. Transient storage failures surface as an error task with Retry.
- Orphaned multipart uploads (tab closed forever) rely on an object-storage lifecycle rule
  (recommended: abort incomplete multipart uploads after 1 day).

### Download

`GET /files/:id/download` returns a presigned `GET` URL (10 minutes) with
`Content-Disposition: attachment` and the original name, so browser and mobile download
directly from storage.

### Deduplication

When the client supplies `sha256` on completion and a blob with that hash already exists in
the workspace, the API reuses the existing `Blob` row and removes the freshly uploaded
object instead of storing a duplicate. Hashing is optional; the web client computes it via
WebCrypto.

## Sharing, collaboration & Phase 1 services

### RBAC (shared policy)

`packages/shared/src/policies.ts` is the single source of truth used by both API and web:

- **OWNER**: manage members, assign any role (including OWNER), remove any member, rename
  workspace, change quota. Never allowed to leave the workspace without an OWNER
  (`409 LAST_OWNER`).
- **ADMIN**: manage members except OWNERs (promote/demote MEMBER↔ADMIN, remove MEMBER),
  rename workspace. Cannot touch OWNERs, grant OWNER, change quota or remove other ADMINs.
- **MEMBER**: use the filesystem and shares; read member list; read-only workspace settings.

Use cases enforce the policy and the last-owner guard inside the tenant context. The
Workspace module adds `ListMembers`, `UpdateMemberRole`, `RemoveMember`, `InviteMember`,
`ListInvitations`, `RevokeInvitation`, `PreviewInvitation`, `AcceptInvitation` and
`UpdateWorkspace` use cases, the `Invitation` entity/repository and `/workspaces/:id/*`
plus `/invitations/:token/*` routes. There is no email delivery yet (Phase 3): the invite
link is returned once at creation and must be shared by the inviter.

### Public share links

`ShareLink` is a bearer capability. Create/list/revoke are workspace-authenticated routes
under `/files/:id/shares`; public read routes live under `/api/v1/public/shares/:token` and
never require a bearer token or workspace header:

1. `GET /public/shares/:token` returns metadata only.
2. `POST /public/shares/:token/unlock` verifies the optional bcrypt password and returns a
   30-minute JWT `accessToken` (audience `ulises:share`, separate from user tokens).
   Unprotected shares still unlock to keep one uniform flow.
3. Content/download/ZIP routes require `X-Share-Token`. Each request re-resolves the share:
   invalid/revoked/expired links or trashed entries yield `404 SHARE_NOT_FOUND`; missing or
   mismatched access tokens yield `401 SHARE_ACCESS_DENIED`.
4. Folder shares validate every `parentId`/`entryId` with `isSelfOrDescendant` against the
   share root, so entries outside the shared subtree are never exposed. Folder listings
   return breadcrumbs relative to the shared root and never expose absolute parent ids.

The public web page `/share/?t=<token>` implements the unlock form and a read-only browser
(file download, folder navigation, ZIP download). Raw tokens and access tokens are kept
out of the service-worker cache (query-string navigations are never cached).

**Download controls.** `ShareLink.allowDownload` (default true) makes a folder link
view-only when false: content listing still works, but `download` and `zip` return
`403 SHARE_DOWNLOAD_DISABLED`. File shares must allow downloads (400 otherwise).
`maxDownloads` (nullable = unlimited) caps the total number of downloads; each file
download or folder ZIP atomically consumes one via `updateMany({ where: { id,
downloadCount: { lt: maxDownloads } }, data: { downloadCount: { increment: 1 } } })` so
concurrent requests cannot exceed the cap; when exhausted the API returns
`410 SHARE_DOWNLOAD_LIMIT_REACHED`. File-share content no longer embeds a presigned
`downloadUrl` — the viewer always calls `/download`, guaranteeing counting and audit for
every file. Public meta/content expose `allowDownload` and `downloadsRemaining`
(`null` = unlimited).

**Audit trail.** Unlock attempts (including missing/wrong passwords as
`UNLOCK_FAILED`), content views, file downloads and ZIP downloads are written
best-effort to `ShareAccessLog` with IP and user agent. Workspace members read them via
`GET /files/:id/shares/:shareId/events?limit=` (newest first, max 200; scoped to the
tenant context and matching entry), and the share modal renders them in an expandable
Activity panel. Events survive link revocation (the share row still exists) and are
deleted only when the share/entry is permanently removed. The log currently has no
retention policy.

### Previews & folder ZIP

- `GET /files/:id/preview` returns a presigned `GET` URL with `inline` disposition; the web
  preview modal renders images, video, audio, PDFs (iframe) and text-like files (fetched
  client-side and truncated at 200k chars), falling back to download for other types.
- `GET /files/:id/zip` and `GET /public/shares/:token/zip` stream a ZIP built with
  `archiver` from storage object streams. Paths are `<folder>/<sub>/<file>`; trashed
  descendants are excluded. `buildFolderZip` walks metadata only and registers each file
  as an empty `PassThrough` with a lazy `open()` factory; `ZipService` pumps sources
  sequentially (one open storage stream at a time, with backpressure) and aborts by
  destroying the archive, current stream and pending placeholders when the client
  disconnects. `IStorageService` gained `createPreviewUrl`, `getObjectStream`,
  `getObjectBytes` and `putObject`.
- Web downloads of authenticated binaries go through `downloadFromApi`, which reuses the
  refresh/retry logic and triggers a blob download using the server's filename.

### Async thumbnails (worker + DB queue)

Thumbnails are the first asynchronous workload and run through a small worker backed by
the database itself (no extra infrastructure):

1. On upload completion, `CompleteUploadUseCase` creates media blobs (images:
   JPEG/PNG/WebP/GIF/AVIF/TIFF; PDF; video) with `thumbnailStatus = PENDING`, calls
   `ensureThumbnailPending` for deduplicated blobs still in `NONE`, and calls
   `IThumbnailNotifier.notify()`.
2. `ThumbnailService` (infrastructure) implements `IThumbnailWorker`/`IThumbnailNotifier`;
   `index.ts` calls `start()` at boot and `stop()` on shutdown (disabled with
   `THUMBNAIL_WORKER_ENABLED=false`). The dedicated entrypoint `src/worker.ts`
   (`npm run dev:worker`, `npm run start:worker -w @ulises/api` → `dist/worker.js`) starts
   the same worker without an HTTP server. `notify()` immediately runs the loop; a 3s
   interval polls for pending work and recovers `PROCESSING` rows older than 5 minutes.
3. Jobs are claimed atomically: `claimThumbnailJobs()` selects `PENDING` (or stale
   `PROCESSING`) blobs and flips each with a conditional `updateMany` on
   `(id, thumbnailStatus, thumbnailUpdatedAt)`; only rows actually updated are processed,
   so multiple API instances can run workers safely without duplicates.
4. `processBlob()` dispatches by source kind (`resolveThumbnailSourceKind`):
   - **image** (≤32 MiB): `getObjectBytes` → `renderThumbnail` (`sharp`, EXIF rotation,
     fit inside 400×400 without upscaling, WebP quality 80);
   - **PDF** (≤32 MiB): `getObjectBytes` → `renderPdfThumbnail` (writes a temp file, runs
     `pdftoppm -png -f 1 -singlefile -scale-to 800`, then `sharp` → WebP);
   - **video** (≤512 MiB): `getObjectStream` piped to a temp file with a byte limiter →
     `renderVideoThumbnail` (`ffmpeg`, one frame at second 1 with fallback to the first
     frame, scaled to ≤800px, then `sharp` → WebP). Temp dirs/files are removed in
     `finally`. `FFMPEG_PATH`/`PDFTOPPM_PATH` override binaries; video defaults to the
     static `@ffmpeg-installer/ffmpeg` binary when available, else `ffmpeg` on PATH.
   - The WebP is uploaded via `putObject` to
     `workspaces/<workspaceId>/thumbnails/<blobId>.webp`, and the blob becomes `READY`
     with key/dimensions. Errors increment `thumbnailAttempts`; transient failures go back
     to `PENDING` for up to 3 attempts, then `FAILED` with `thumbnailError`; unsupported
     or oversized sources and missing tools fail immediately (`FAILED`).
5. `GET /files/:id/thumbnail` (tenant-scoped) returns the status plus a presigned inline
   URL when `READY`. The web `FileThumbnail` component caches presigned URLs per
   entry+updatedAt, polls while pending, and falls back to the type icon otherwise.
   `DeleteEntryPermanentlyUseCase` removes thumbnail objects alongside blob objects when
   blobs become unreferenced.

Thumbnails live on `Blob`, so content dedupe and versions reuse or regenerate them
naturally. Media transcoding (re-encoding videos/audio for adaptive playback) remains a
Phase 2+ topic; previews play the stored original when the browser supports its codec.

### Dedicated worker, maintenance & hardening

- **Worker entrypoint**: `apps/api/src/worker.ts` validates env, sets up the container and
  starts `ThumbnailService` + `MaintenanceService`, with graceful SIGINT/SIGTERM shutdown.
  API flags `THUMBNAIL_WORKER_ENABLED=false` and `MAINTENANCE_ENABLED=false` let you move
  the background work out of API instances in production. Timers are deliberately not
  `unref`'d so the worker process stays alive.
- **Maintenance** (`MaintenanceService`, token `MaintenanceService`) runs on startup and
  every 6 hours: deletes `ShareAccessLog` rows older than `AUDIT_RETENTION_DAYS` (default
  90; `0` disables), and deletes `PENDING` `UploadSession` rows expired more than
  `UPLOAD_SESSION_RETENTION_DAYS` ago (default 7; `0` disables). Deletes are idempotent
  and can run on several instances. Orphaned S3 multipart uploads still rely on the bucket
  lifecycle rule.
- **CORS allowlist**: when `CORS_ORIGINS` is set (comma-separated), the API only accepts
  those browser origins; when unset, it reflects the request origin (dev + Capacitor
  defaults). `parseCorsOrigins` is unit tested.
- **Production build**: `npm run build -w @ulises/api` runs `prisma generate && tsc` and
  then `scripts/copy-generated.mjs` to copy the Prisma-generated JS/runtime into
  `dist/generated`, since `tsc` does not emit those `.js` files. `node dist/index.js` and
  `node dist/worker.js` both run without ts-node.

### Search

`GET /files/search` returns `{ items, total, limit, offset }` and accepts `kind`
(`FILE|FOLDER`), `mime` (prefix, case-insensitive, e.g. `image/`, `application/pdf`),
`modifiedAfter`/`modifiedBefore` (ISO dates against `updatedAt`), `sort`
(`name|updatedAt|size`), `order` (`asc|desc`), `limit` (max 100) and `offset`. Migration
`20261225190000_search_trgm_index` enables `pg_trgm` and adds a GIN trigram index on
`FileEntry.name` for the `contains`/`ILIKE` search.

The explorer triggers search after a 400 ms debounce (2+ characters) while keeping Enter
as an immediate search, and offers filters for kind, media prefix, modified time (24h /
7d / 30d / 90d), sort field and direction. The result subtitle shows totals and whether
only the first 100 matches are displayed (backend supports `offset` for future “load
more”).

### Rate limiting

`createRateLimiter({ windowMs, max, name })` is a fixed-window middleware keyed by
`req.ip` plus a logical scope, with `RateLimit-*` headers, `Retry-After` and
`429 RATE_LIMITED`. Applied to register+login (60/15 min), refresh (120/15 min), upload
endpoints (600/15 min), public share unlock (20/15 min) and all public share routes
(2000/15 min).

Stores (`RateLimitStore`):
- `MemoryRateLimitStore` — per-process; used when `RATE_LIMIT_REDIS_URL` is unset (dev,
  tests) and as the fallback when Redis errors.
- `RedisRateLimitStore` — single shared ioredis client running an atomic Lua script
  (`INCR` + `PEXPIRE` on first hit) under keys `ulises:rl:<scope>:<ip>`; suitable for
  multiple API instances. Errors log a throttled warning and fall back to in-memory
  counters (availability over strictness). `closeRateLimitStore()` quits Redis on API
  shutdown. Redis is part of Docker Compose on `localhost:6380`.

### PWA

`apps/web/public/manifest.webmanifest` plus icons (`public/icons/*`, `favicon.ico`) make
the web app installable. `public/sw.js` precaches the static shells, serves navigations
network-first with an offline fallback to the cached app shell, cache-first for hashed
`/_next/static` and icon assets, and never caches API/storage or URLs with query strings.
`ServiceWorkerRegister` registers it only in production builds. The Capacitor shell
continues to embed the same `out/` bundle.

### Web routes added in Phase 1

- `/invite/?token=…` — invitation preview; redirects through `/login/?next=…` or
  `/register/?next=…` preserving the invite URL, then accepts and switches workspace.
- `/share/?t=…` — public share viewer (password unlock, file download, folder browser,
  ZIP download), no session required.
- Explorer additions: preview modal, share modal (create/copy/revoke), members & workspace
  settings modal (members, roles, quota, invite links), folder ZIP action, search filter
  and sort controls.

## Auth design

- **Access token**: JWT (HS256 via `jsonwebtoken`), 15 minutes, carries user id/email.
- **Refresh token**: opaque `${sessionId}.${secret}`; only `sha256(secret)` is stored.
  Every refresh rotates the secret; presenting an old token after rotation revokes the
  whole session (reuse detection). 30-day expiry.
- **Passwords**: bcrypt (cost 12).
- **Registration** atomically creates the user, a personal workspace and an `OWNER`
  membership, then returns a token pair.
- **Logout** deactivates the session tied to the refresh token.

## Web client

- Next.js 16 App Router with `output: "export"` and `trailingSlash: true`; pages are
  static and auth is entirely client-side (no cookies, no server sessions).
- `session.ts` stores `{ accessToken, refreshToken, user, workspaces, activeWorkspaceId }`
  in `localStorage` and emits a `SESSION_EVENT`.
- `api.ts` wraps `fetch`: injects `Authorization` and `X-Workspace-Id`, unwraps the
  envelope, maps errors to `ApiError`, and on `401` performs a **single-flight** refresh
  before retrying once. Failed refresh clears the session and redirects to `/login/`.
- `AuthProvider` exposes `user`, `workspaces`, `activeWorkspace`, `login`, `register`,
  `createWorkspace`, `selectWorkspace`, `logout`.
- `RequireAuth` guards the explorer and waits for session hydration to avoid redirect
  flicker on static hosting.
- `Explorer` implements the file browser: workspace switcher, folder tree/breadcrumbs,
  search, drag-and-drop uploads with per-file progress, new version, rename, move
  (`FolderPicker`), versions (`VersionsModal`), trash/restore/delete-permanent, storage
  usage, transfers panel, responsive sidebar/drawer.
- Since the output is a static bundle, **never touch `window`/`localStorage` at module
  scope** and mark every interactive component `"use client"`.

## Mobile

`apps/mobile` is a Capacitor 9 shell with `webDir: "../web/out"`, app id `com.ulises.app`.
`npm run mobile:sync` rebuilds the web export and syncs it into native projects. Native
platform directories (`android/`, `ios/`) are generated on demand and gitignored.
`NEXT_PUBLIC_API_URL` is baked in at build time, and API + bucket CORS must allow the
Capacitor origins (`capacitor://localhost`, `https://localhost`).

## Testing

- **API (Jest, 17 suites / 100 tests)**: domain/application tests (path handling, file tree
  rules, cycle/collision guards, trash restore rules, search use case incl. mime/date
  filters, folder ZIP helper, ZipService bounded concurrency/cancellation, multipart
  part-count/part-validation helpers, thumbnail helpers + real `sharp`/`pdftoppm`/`ffmpeg`
  render tests for images/PDF/video), RBAC policy, ShareLink entity (expiry, revocation,
  download flags/limits) + share access token isolation, rate limiter (memory + Redis
  Lua contract + fallback), retention utilities, MaintenanceService purge logic, CORS
  allowlist parsing, Prisma tenant-extension tests, error envelope (malformed JSON,
  payload too large) and security headers/middleware tests, and Supertest HTTP smoke
  tests. No database required for `npm test`.
- **Shared (`node --test`)**: constants/contract sanity.
- **E2E smoke**: `scripts/smoke/` (8 suites) run with `npm run smoke` against a live API;
  CI (`.github/workflows/ci.yml`) boots Postgres + MinIO + Redis, builds `dist/`, starts
  the compiled API with Redis rate limiting enabled, and runs build, typecheck, unit tests
  and the full smoke suite.
- The full Phase 0 and Phase 1 flows were additionally verified end-to-end through the
  real browser UI (multipart pause/resume/retry, sharing pages, view-only/download limits,
  thumbnails, search debounce and filters).

## Known trade-offs / next steps

- Small files use one presigned PUT; large files (> 8 MiB) use S3 multipart with 8 MiB
  parts up to `MAX_FILE_SIZE_BYTES` (5 GiB). The client uploads parts sequentially; resume
  works within the browser session (including after transient failures) but a full page
  reload loses the local `File` handle. Abandoned multipart uploads need a bucket lifecycle
  rule to be aborted automatically.
- ZIP downloads are streamed with bounded concurrency (one storage stream open at a time)
  and work for large folders, but the ZIP itself is not resumable and the API still
  proxies its bytes (a presigned server-side archive would need extra storage/worker).
- Previews are browser-native (image/video/audio/PDF/text); text preview fetches the
  presigned object directly, so bucket CORS must allow `GET`. Thumbnails cover raster
  images (≤32 MiB), PDFs (≤32 MiB, first page via `pdftoppm`) and video (≤512 MiB, frame
  via `ffmpeg`), rendered to 400px WebP; **media transcoding** (e.g., H.264/WebM variants,
  HLS) is not implemented and remains a heavier Phase 2+ workload. Thumbnails are
  generated by a DB-backed worker (in-process by default, or the dedicated `worker.ts`
  process); the queue lives in Postgres, which suits current scale — heavy media workloads
  would move to a real queue (Redis/BullMQ) or a separate service (e.g., Rust) behind the
  same interfaces.
- Search uses a case-insensitive `contains` query over active names backed by a GIN
  trigram index; it does not search file contents and returns at most 100 rows per page
  (the web UI does not yet implement “load more” even though `offset` exists).
- Invitations return a link; transactional email delivery is deferred until a mailbox /
  email provider exists (Phase 3).
- Rate limiting supports Redis for multiple API instances; when Redis is unavailable it
  fails open to in-memory counters. Fixed-window semantics (not sliding-window).
- Share audit logs are purged by `MaintenanceService` after `AUDIT_RETENTION_DAYS`
  (default 90 days) and only cover share events (no general workspace activity feed yet;
  the purge is delete-only, no archival).
- The refresh flow stores tokens in `localStorage`; for higher-security deployments move
  refresh tokens to `HttpOnly` cookies once the API and web share an origin.
