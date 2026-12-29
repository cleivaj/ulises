# Ulises

**Your personal cloud.** A file explorer for web, desktop and mobile — built as a real
multi-tenant product from day one.

| Name | What it is |
| --- | --- |
| **Ulises** | The product and the clients (web PWA, mobile shell, desktop later) |
| **Olimpo** | The backend platform (Express + TypeScript + DDD API) |
| **Ítaca** | The storage/backup layer (S3-compatible: Cloudflare R2 in production, MinIO in dev) |

Phase 0 delivered the vertical slice (accounts, workspaces, virtual file tree, presigned
uploads/downloads, versions, trash/restore, web UI + Capacitor shell). **Phase 1 adds
collaboration, sharing and large-file uploads**: workspace members, roles and invitations,
workspace settings/quota, public share links (expiry, optional password, file or folder
browsing, view-only links, download limits, access activity log, ZIP of shared folders),
inline previews (image, video, audio, PDF, text),
streaming ZIP of folders, richer search (type filter, sort, pagination), S3 **multipart
uploads** with pause/resume/retry/cancel for files above 8 MiB, **async thumbnails** for
images, PDF and video with a DB-backed worker, Redis-backed rate limiting, search filters
(media type, date range, kind, sort, pagination + Postgres trigram index) and an
installable PWA with an offline app shell. Phase 1 is complete and CI-tested. See
[ARCHITECTURE.md](./ARCHITECTURE.md), [SECURITY.md](./SECURITY.md) and
[ROADMAP.md](./ROADMAP.md).

## Monorepo layout

```
ulises/
├── apps/
│   ├── api/         Olimpo API — Express 5 + TypeScript + DDD, Prisma 7 + Postgres, S3/R2
│   ├── web/         Next.js 16 static export + Tailwind 4 + React 19
│   ├── mobile/      Capacitor 9 shell (wraps apps/web/out — no duplicated UI)
│   └── desktop/     Tauri 2 shell + Rust local filesystem commands (same web bundle)
├── packages/
│   └── shared/      @ulises/shared — DTOs, limits and constants shared by API and web
├── docker-compose.yml   Postgres 16 (host :5433) + MinIO (:9000 API, :9001 console)
├── ARCHITECTURE.md
├── ROADMAP.md
└── README.md
```

## Tech stack

- **Runtime**: Node.js 22+ (developed on Node 26), npm workspaces (no pnpm required)
- **API**: Express 5, TypeScript 6, `tsyringe` DI, Zod 4 validation, Prisma 7 (`prisma-client-js`
  + `@prisma/adapter-pg`), PostgreSQL 16, AWS SDK v3 (S3-compatible), `archiver` (streaming
  ZIP), `sharp` (thumbnail generation)
- **Web**: Next.js 16 App Router (`output: "export"`), React 19, Tailwind CSS 4, `lucide-react`
- **Mobile**: Capacitor 9 (Android/iOS) reusing the same web bundle
- **Storage**: Cloudflare R2 (S3 API) in production; MinIO locally

## Quick start

Prerequisites: Node 22+ (CI uses Node 24), npm 10+, Docker with Compose. For media
thumbnails install **poppler-utils** (`pdftoppm`) and optionally system `ffmpeg` on PATH
(video thumbnails fall back to the static binary shipped by `@ffmpeg-installer/ffmpeg`,
which is installed as an npm dependency). `unzip` is only needed for the E2E smoke tests.

```bash
# 1. Install dependencies (all workspaces)
npm install

# 2. Start Postgres (:5433), MinIO (:9000 / console :9001) and Redis (:6380)
npm run db:up

# 3. Environment files
cp apps/api/.env.example apps/api/.env          # already created in local dev
cp apps/web/.env.example apps/web/.env.local    # already created in local dev

# 4. Build the shared contracts package (API and web import its dist/)
npm run build:shared

# 5. Apply database migrations (prisma migrate dev)
npm run db:migrate

# 6. Run API (:3001) and web (:3000) together
npm run dev
```

Open http://localhost:3000, create an account and start uploading. The API health check is
`GET http://localhost:3001/api/v1/health`. MinIO console: http://localhost:9001
(`ulises` / `ulises123`).

> **Note on MinIO image:** MinIO stopped publishing official Docker Hub images in 2025, so
> `docker-compose.yml` uses the community mirror `pgsty/minio` / `pgsty/mc` (same binaries).
> Anything S3-compatible works — point `STORAGE_*` at R2, LocalStack, SeaweedFS, etc.

## Environment variables

### `apps/api/.env`

| Variable | Description |
| --- | --- |
| `NODE_ENV` | `development` / `production` / `test` |
| `PORT` | API port (default `3001`) |
| `DATABASE_URL` | Postgres connection string (compose exposes `localhost:5433`) |
| `JWT_SECRET` | HMAC secret for access tokens — use a long random value in production |
| `STORAGE_ENDPOINT` | S3 endpoint (`http://localhost:9000` for MinIO, `https://<ACCOUNT_ID>.r2.cloudflarestorage.com` for R2) |
| `STORAGE_REGION` | `us-east-1` for MinIO, `auto` for R2 |
| `STORAGE_BUCKET` | Bucket name (`ulises`) |
| `STORAGE_ACCESS_KEY_ID` / `STORAGE_SECRET_ACCESS_KEY` | S3 credentials / R2 API token |
| `STORAGE_FORCE_PATH_STYLE` | `true` for MinIO, `false` for R2 |
| `FRONT_URL` | Public web origin used to build invite and share links (e.g. `http://localhost:3000` or `https://app.example.com`). CORS reflects the request origin. |
| `RATE_LIMIT_REDIS_URL` | Optional (`redis://localhost:6380` with Docker Compose). When set, rate limits use Redis with an atomic Lua counter shared across API instances; if Redis fails the limiter falls back to in-memory counters. Without it, limits are per process. |
| `FFMPEG_PATH` / `PDFTOPPM_PATH` | Optional overrides for the `ffmpeg` and `pdftoppm` binaries used for video/PDF thumbnails. Defaults: bundled `@ffmpeg-installer/ffmpeg` (or `ffmpeg` on PATH) and `pdftoppm` on PATH. |
| `THUMBNAIL_WORKER_ENABLED` | Optional (`true` by default). Set to `false` to disable the in-process thumbnail worker on an API instance (e.g., when running the dedicated worker process). Claims are atomic, so multiple instances can run the worker safely. |
| `MAINTENANCE_ENABLED` | Optional (`true` by default). Enables the periodic cleanup job inside the API process (audit retention + expired pending upload sessions). |
| `AUDIT_RETENTION_DAYS` | Optional (`90` by default). Share access audit events older than this are purged; `0` disables the purge. |
| `UPLOAD_SESSION_RETENTION_DAYS` | Optional (`7` by default). `PENDING` upload sessions expired more than this many days ago are deleted; `0` disables the cleanup. |
| `CORS_ORIGINS` | Optional. Comma-separated allowlist of browser origins (e.g., `https://app.example.com,capacitor://localhost,https://localhost`). When unset, CORS reflects the request origin (dev/local default). |
| `REGISTRATION_ENABLED` | Optional (`true` by default; production compose defaults to `false`). When `false`, `POST /auth/register` requires a valid `inviteToken` for the invited email; open sign-up is disabled and `/auth/config` reports it. |

### `apps/web/.env.local`

| Variable | Description |
| --- | --- |
| `NEXT_PUBLIC_API_URL` | Base API URL **including** `/api/v1` (default `http://localhost:3001/api/v1`). Inlined at build time. |

## Using Cloudflare R2 in production

1. Create an R2 bucket (e.g. `ulises`) and an R2 API token with **Object Read & Write**.
2. Set `STORAGE_ENDPOINT=https://<ACCOUNT_ID>.r2.cloudflarestorage.com`,
   `STORAGE_REGION=auto`, `STORAGE_FORCE_PATH_STYLE=false`, bucket and token keys.
3. Configure **bucket CORS** so the browser can `PUT` directly to presigned URLs and follow
   download redirects:

```json
[
  {
    "AllowedOrigins": [
      "http://localhost:3000",
      "https://app.your-domain.com",
      "capacitor://localhost",
      "https://localhost"
    ],
    "AllowedMethods": ["PUT", "GET", "HEAD"],
    "AllowedHeaders": ["Content-Type"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

4. Tunnel/upload flow: the API signs a `PUT` with the declared `Content-Type`; the client
   **must send the exact headers returned by `/files/upload/presign`** when performing the
   `PUT`, then call `/files/upload/complete` with the `uploadId` (and optionally the file's
   SHA-256 for deduplication inside the workspace).

Uploads go **directly from client to storage** (no file bytes pass through the API); the
API only issues short-lived presigned URLs (15 min upload / 10 min download) and verifies
the object with `HeadObject` on completion.

### Multipart uploads (files above 8 MiB)

`POST /files/upload/presign` returns `mode: "MULTIPART"` for files larger than
`MULTIPART_THRESHOLD_BYTES` (8 MiB): no single URL is returned; instead the response
carries `partSize` (8 MiB), `totalParts` and a 24-hour session. The client then:

1. requests part URLs in batches with `POST /files/upload/:uploadId/parts/presign`
   (`{ partNumbers: [1..50] }` — URLs are valid for 15 minutes and can be re-requested);
2. `PUT`s each part (`file.slice(offset, offset + partSize)`) directly to storage — the
   client never needs to read ETags: the API lists the uploaded parts with S3 `ListParts`;
3. checks progress/resume state with `GET /files/upload/:uploadId` (`uploadedParts`);
4. calls `POST /files/upload/complete` when all parts are uploaded. The server validates
   that every part exists, that all parts except the last are exactly 8 MiB and that the
   last has the remaining bytes, completes the S3 multipart upload, verifies the final
   `HeadObject` size and commits the blob/entry/version inside a transaction;
5. may abort with `DELETE /files/upload/:uploadId`, which aborts the storage multipart
   upload and cancels the session.

The web explorer implements this flow with per-file progress, **Pause / Resume**, **Retry**
(reconciling already-uploaded parts from the server) and **Cancel**, and automatically
retries parts through the session after transient storage/network failures. A bucket
lifecycle rule aborting incomplete multipart uploads after ~1 day is recommended on R2 to
clean up sessions abandoned forever. Part uploads do not require exposing the `ETag`
header, so the R2 CORS policy above is sufficient as-is.

### Async thumbnails (images, PDF, video)

Uploads of raster images (`image/jpeg`, `image/png`, `image/webp`, `image/gif`,
`image/avif`, `image/tiff`), PDFs (`application/pdf`) and videos (`video/*`, e.g. mp4,
webm, mov, mkv) trigger a background thumbnail job; the upload response is never blocked
by processing.

- State lives on `Blob`: `thumbnailStatus` (`NONE → PENDING → PROCESSING → READY | FAILED`),
  `thumbnailKey`, dimensions, attempts and last error. Existing image blobs were backfilled
  to `PENDING` by the migration.
- The worker runs in-process with the API by default (`THUMBNAIL_WORKER_ENABLED`), or in
  a dedicated process via `npm run dev:worker` / `npm run start:worker -w @ulises/api`
  (`apps/api/src/worker.ts`). On completion the use case marks the blob `PENDING` and wakes
  the worker; a 3-second poll picks up pending jobs and reclaims `PROCESSING` jobs stuck
  for more than 5 minutes (e.g., after a crash). Claims use a conditional `updateMany`, so
  several API/worker instances can run safely without processing the same blob twice.
- Processing per type:
  - **images** (≤32 MiB): EXIF rotation, fit inside 400×400 without upscaling, WebP
    (quality 80) with `sharp`;
  - **PDF** (≤32 MiB): first page rendered with `pdftoppm` (`poppler-utils`) at up to 800px,
    then resized/converted to WebP with `sharp`;
  - **video** (≤512 MiB): streamed to a temp file, one frame extracted with `ffmpeg`
    (second 1, falling back to the first frame for short clips), converted to WebP;
  - output is uploaded to `workspaces/<workspaceId>/thumbnails/<blobId>.webp`, dimensions
    are stored on the blob, and temp files are always removed. `FFMPEG_PATH`/`PDFTOPPM_PATH`
    override binaries; video defaults to the static `@ffmpeg-installer` binary if present.
  - Transient failures retry up to 3 attempts, then become `FAILED` with the error recorded;
    unsupported or oversized sources fail immediately (`FAILED`); missing tools fail
    immediately with a clear error.
- `GET /files/:id/thumbnail` returns the state and, when `READY`, a short-lived presigned
  inline URL. Thumbnails belong to the **blob**, so deduplicated uploads and new versions
  reuse or regenerate them; permanent blob deletion removes the thumbnail object too.
- The web explorer shows the thumbnail in the file row (`FileThumbnail` component), polls
  briefly while `PENDING`/`PROCESSING`, and falls back to the file-type icon for
  non-media, failures or expired URLs. `.env.example` documents all worker/env flags.

### Worker process & maintenance

`npm run dev:worker` (or `npm run start:worker -w @ulises/api` against the compiled `dist/`)
starts a worker-only process with no HTTP server. It runs the thumbnail worker and the
periodic maintenance job. In production you can set `THUMBNAIL_WORKER_ENABLED=false` and
`MAINTENANCE_ENABLED=false` on API instances and run one or more workers separately; both
use atomic claims/idempotent deletes, so multiple instances are safe.

Maintenance runs immediately on start and every 6 hours:

- deletes `ShareAccessLog` rows older than `AUDIT_RETENTION_DAYS` (default 90; `0` = keep
  forever);
- deletes `PENDING` `UploadSession` rows whose expiry is older than
  `UPLOAD_SESSION_RETENTION_DAYS` (default 7; `0` = disabled). Orphaned S3 multipart
  uploads still require a bucket lifecycle rule.

`npm run build -w @ulises/api` runs `prisma generate && tsc` and copies the generated
Prisma client into `dist/generated` (`scripts/copy-generated.mjs`), so `node dist/index.js`
and `node dist/worker.js` work without ts-node.

### Streaming ZIPs

Folder downloads (`/files/:id/zip` and public share ZIPs) are streamed by `ZipService`
with a bounded producer: the folder is walked using metadata only, each file is registered
as an empty `PassThrough`, and a sequential pump opens **one storage object stream at a
time**, piping it with backpressure before opening the next. Cancelling the response
destroys the archive, the current storage stream and the pending placeholders; nothing is
written to API disk. Memory stays bounded even for large folders.

## API overview (all routes under `/api/v1`)

Responses use the envelope `{ message, payload }` on success and
`{ message, errorCode, ok: false }` on errors. Zod validation failures return `400` with
`{ message, errors, details, ok: false }`.

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/health` | — | Liveness probe |
| `POST` | `/auth/register` | — | Creates user + personal workspace + session; returns access/refresh tokens |
| `POST` | `/auth/login` | — | Email/password login |
| `POST` | `/auth/refresh` | — | Rotates the opaque refresh token (reuse revokes the session) |
| `POST` | `/auth/logout` | — | Deactivates the session for a refresh token |
| `GET` | `/auth/me` | Bearer | Current user |
| `GET` | `/workspaces` | Bearer | Workspaces the user belongs to (with role and quota) |
| `POST` | `/workspaces` | Bearer | Creates a workspace (owner membership) |
| `PATCH` | `/workspaces/:workspaceId` | Bearer + workspace | Rename workspace (OWNER/ADMIN) and/or change quota (OWNER only) |
| `GET` | `/workspaces/:workspaceId/members` | Bearer + workspace | Lists members with roles (any member) |
| `PATCH` | `/workspaces/:workspaceId/members/:userId` | Bearer + workspace | Changes a member's role (RBAC rules + last-OWNER guard) |
| `DELETE` | `/workspaces/:workspaceId/members/:userId` | Bearer + workspace | Removes a member (cannot remove the last OWNER) |
| `GET` | `/workspaces/:workspaceId/invitations` | Bearer + workspace | Open invitations (OWNER/ADMIN) |
| `POST` | `/workspaces/:workspaceId/invitations` | Bearer + workspace | Creates an invite link for an email + role (OWNER/ADMIN); returned once |
| `DELETE` | `/workspaces/:workspaceId/invitations/:id` | Bearer + workspace | Revokes a pending invitation |
| `GET` | `/invitations/:token` | — | Public preview of an invitation (workspace, inviter, role, email, status) |
| `POST` | `/invitations/:token/accept` | Bearer | Accepts an invitation (must be signed in with the invited email) |
| `GET` | `/files?parentId=` | Bearer + workspace | Lists a folder + breadcrumbs |
| `GET` | `/files/trash` | Bearer + workspace | Trash roots (items whose parent isn't trashed) |
| `GET` | `/files/search?q=&kind=&mime=&modifiedAfter=&modifiedBefore=&sort=&order=&limit=&offset=` | Bearer + workspace | Case-insensitive name search (GIN trigram index on `name`); `kind=FILE\|FOLDER`, `mime` prefix (ex.: `image/`, `application/pdf`), ISO dates for `updatedAt`, `sort=name\|updatedAt\|size`, `order=asc\|desc`; returns `{ items, total, limit, offset }` |
| `GET` | `/files/usage` | Bearer + workspace | Used bytes, quota and file count (includes trash) |
| `POST` | `/files/folders` | Bearer + workspace | Creates a folder |
| `PATCH` | `/files/:id` | Bearer + workspace | Rename and/or move (validates cycles/collisions) |
| `POST` | `/files/:id/copy` | Bearer + workspace | Copies a file/folder subtree to `parentId` (auto-suffixes name on conflict; reuses blobs and versions) |
| `DELETE` | `/files/:id` | Bearer + workspace | Moves item + active subtree to trash |
| `POST` | `/files/:id/restore` | Bearer + workspace | Restores same-timestamp subtree; orphaned roots go to workspace root |
| `DELETE` | `/files/:id/permanent` | Bearer + workspace | Permanently deletes a trashed subtree and unreferenced blobs |
| `POST` | `/files/upload/presign` | Bearer + workspace | New file upload **or** new version when `fileId` is provided; returns `mode` (`SINGLE` with one presigned PUT, or `MULTIPART` with `partSize`/`totalParts` and a 24h session) |
| `POST` | `/files/upload/:uploadId/parts/presign` | Bearer + workspace | Multipart: presigned PUT URLs for 1–50 `partNumbers` (15 min each) |
| `GET` | `/files/upload/:uploadId` | Bearer + workspace | Multipart session status + `uploadedParts` (for resume/retry) |
| `DELETE` | `/files/upload/:uploadId` | Bearer + workspace | Cancels a pending upload and aborts the storage multipart upload |
| `POST` | `/files/upload/complete` | Bearer + workspace | Single: verifies size. Multipart: validates parts, completes the S3 upload, then verifies size and applies optional SHA-256 dedupe; commits entry/version |
| `GET` | `/files/:id/download` | Bearer + workspace | Presigned download URL (attachment disposition) |
| `GET` | `/files/:id/preview` | Bearer + workspace | Presigned **inline** URL for previews (image/video/audio/PDF/text) |
| `GET` | `/files/:id/thumbnail` | Bearer + workspace | `{ status, url, width, height }`: `url` is a presigned inline WebP when `status` is `READY`; otherwise `PENDING`/`PROCESSING`/`FAILED`/`NONE` |
| `GET` | `/files/:id/zip` | Bearer + workspace | Streams a ZIP of an active folder subtree (`Folder/…` paths) |
| `GET` | `/files/:id/versions` | Bearer + workspace | Version history with blob metadata |
| `POST` | `/files/:id/shares` | Bearer + workspace | Creates a public share link (`{ expiresInHours?: number \| null, password?: string, allowDownload?: boolean, maxDownloads?: number \| null }`; default 7 days, downloads allowed and unlimited; file links must allow downloads); token/url returned once |
| `GET` | `/files/:id/shares` | Bearer + workspace | Lists share links for an item (no tokens) with access/download counters |
| `GET` | `/files/:id/shares/:shareId/events?limit=` | Bearer + workspace | Audit trail for a link (newest first, max 200): `UNLOCK`, `UNLOCK_FAILED`, `VIEW`, `DOWNLOAD`, `ZIP` with time, entry, IP and user agent |
| `DELETE` | `/files/:id/shares/:shareId` | Bearer + workspace | Revokes a share link |
| `GET` | `/public/shares/:token` | — | Public metadata: name, kind, size, expiry, whether a password is required |
| `POST` | `/public/shares/:token/unlock` | — | Verifies the optional password and returns a short-lived `accessToken` |
| `GET` | `/public/shares/:token/content?parentId=` | `X-Share-Token` | File: metadata + download availability. Folder: listing + breadcrumbs of the current folder. Includes `allowDownload` and `downloadsRemaining` |
| `GET` | `/public/shares/:token/download?entryId=` | `X-Share-Token` | Presigned download URL for a file (or a file inside the shared folder); consumes one download |
| `GET` | `/public/shares/:token/zip?entryId=` | `X-Share-Token` | Streams a ZIP of the shared folder (or a subfolder); consumes one download |

Invitation tokens and share-link tokens are stored only as SHA-256 hashes. Public share
access is scoped to the shared subtree: folder listings and downloads reject any entry
outside the shared folder, and shares of trashed entries or expired/revoked links return
`404 SHARE_NOT_FOUND`.

**Share controls & audit trail:** folder links can be created **view-only**
(`allowDownload: false`; visitors can browse but downloads/ZIP return
`403 SHARE_DOWNLOAD_DISABLED`). Any link can set a **download limit** (`maxDownloads`);
each file download or ZIP archive consumes one download via an atomic conditional
increment, and further downloads return `410 SHARE_DOWNLOAD_LIMIT_REACHED` (the public
viewer updates the remaining count and disables the buttons). File-share content never
returns a presigned URL directly, so every file download is counted and logged. Public
events (`UNLOCK`, `UNLOCK_FAILED`, `VIEW`, `DOWNLOAD`, `ZIP`) are recorded in
`ShareAccessLog` with IP/user agent and exposed only to workspace members via
`GET /files/:id/shares/:shareId/events`; the share modal shows an **Activity** panel per
link. Auth endpoints are rate-limited per IP (60 requests / 15 min for
register+login, 120 for refresh), share unlock to 20 attempts / 15 min and upload
endpoints (presign/parts/complete/abort) to 600 requests / 15 min; responses include
`RateLimit-*` headers and `429 RATE_LIMITED` with `Retry-After`.

**Workspace context** is required on `/files/*`: send `X-Workspace-Id: <uuid>` (or use
`/workspaces/:workspaceId/...` / `?workspaceId=`). Requests without a valid membership get
`403 WORKSPACE_CONTEXT`.

## Scripts (repo root)

| Script | What it does |
| --- | --- |
| `npm run dev` | Runs API (nodemon + ts-node) and web (Next dev) concurrently |
| `npm run dev:api` / `npm run dev:web` | Each side individually |
| `npm run dev:worker` | Runs the API thumbnail/maintenance worker as a standalone process (nodemon) |
| `npm run build` | Builds `@ulises/shared`, API (`prisma generate && tsc` + copies Prisma client to `dist/generated`) and web (`out/`) |
| `npm run build:shared` | Compiles `packages/shared` to `dist/` (needed before API/web dev) |
| `npm test` | API unit tests (Jest) + shared tests (`node --test`) |
| `npm run typecheck` / `npm run lint` | TypeScript checks for API and web |
| `npm run db:up` / `npm run db:down` | Start/stop Postgres + MinIO + Redis |
| `npm run smoke` | Runs the E2E smoke suites in `scripts/smoke/` against a running API (`API_URL` overrides the default `http://localhost:3001/api/v1`) |
| `npm run db:migrate` | `prisma migrate dev` |
| `npm run db:generate` | Regenerate Prisma Client into `apps/api/src/generated/prisma` |
| `npm run mobile:sync` | Rebuilds web and copies `out/` into the Capacitor project |
| `npm run desktop:sync` / `desktop:build` | Rebuilds web for Tauri and compiles the desktop app (Linux AppImage/.deb) |
| `npm run version:bump -- patch\|minor\|major\|x.y.z` | Bumps the monorepo version in all `package.json` files + `package-lock.json` (same version drives Android `versionName`/`versionCode`) |

## Hosting (produção)

A stack de produção para uso pessoal (PC + Cloudflare Tunnel + R2 + Caddy) está
em `docker-compose.prod.yml`, `deploy/Caddyfile` e `apps/api/Dockerfile`, com
deploy reproduzível em `scripts/deploy/up.sh` e runbook completo em
[HOSTING.md](./HOSTING.md). Resumo do dia a dia (scripts locais em `~/scripts`):

```bash
~/scripts/ulises-start.sh      # ligar
~/scripts/ulises-stop.sh       # desligar
~/scripts/ulises-status.sh     # estado + checks
~/scripts/ulises-deploy.sh     # após alterações de código (rebuild + migrações)
```

## Mobile (Capacitor)

The mobile app is the **same** web frontend packaged in a native WebView:

```bash
# One-time, on a machine with Android Studio / Xcode:
npm run add:android -w @ulises/mobile
npm run add:ios -w @ulises/mobile

# After every frontend change:
npm run mobile:sync

# Open the native project:
npm run open:android -w @ulises/mobile
npm run open:ios -w @ulises/mobile
```

Remember that `NEXT_PUBLIC_API_URL` is compiled into the bundle at build time — for a
device build it must point to an API reachable from the phone (LAN IP or HTTPS domain), not
`localhost`, and the storage bucket CORS must allow the Capacitor origins
(`capacitor://localhost`, `https://localhost`).

**Hybrid Local files + offline + in-app PDF viewer (Android, v0.5):** the sidebar has **Local files** next to
**My files** (Cloud). On Android it uses **All files access** (`MANAGE_EXTERNAL_STORAGE`)
to show **Internal storage** + SD cards automatically (no per-folder SAF picker),
manage local files (copy/move, rename/delete, ZIP create/extract, share sheet,
recursive search, favorites/recents, open with other apps), select files/folders
and **Upload to Cloud** (recursive folder upload, streaming single/multipart),
and use **Save to device** / **Save folder to device** to download cloud
files/folders into device storage. **Offline** lets you pin files/folders to
app-private storage for offline viewing, and queues uploads/downloads started
without network until connectivity returns. Cloud also has server-side **Copy**
(`POST /files/:id/copy`). Intent filters let Ulises handle `ACTION_VIEW` for folders
and all files (`*/*`) from other apps; tapping a local file opens it in another app
via FileProvider + “Open with”, while the checkbox selects it for upload. Android has no public API to force a third-party app
as the universal default file manager or replace the system picker (DocumentsUI);
grant All files access and choose Ulises in “Open with” where the OEM allows.
The native plugin lives in `apps/mobile/native/android/LocalFilesPlugin.java` and
is injected into the generated Android project by `scripts/mobile/patch-android.mjs`.

**Versioning & updates:** `package.json` is the single source of truth
(`npm run version:bump -- patch|minor|major|x.y.z`). The Android app checks
`GET /api/v1/mobile/latest` on launch/resume against the rolling `android-latest`
release and shows an in-app update banner (`MobileUpdatePrompt`). Stable
sideload updates require the same signing key: run
`bash scripts/mobile/create-keystore.sh` once and add the four
`ANDROID_KEYSTORE_*` / `ANDROID_KEY_*` GitHub Actions secrets (see
[`HOSTING.md`](./HOSTING.md#mobile-capacitor--apk)).

## Tests & quality

```bash
npm test                          # Jest unit tests (API) + node:test (shared)
npm run typecheck                 # tsc --noEmit for API and web
npm run build                     # full production build (shared + API + static web)
npm run db:deploy -w @ulises/api  # apply migrations (production/CI)
npm run smoke                     # E2E smoke suites against a running API
```

Jest (18 suites, 102 tests) covers domain utilities, RBAC policy, share-link entity
(expiry, revocation, download flags/limits) and share access tokens, rate limiting
(memory + Redis store contract + fallback), multipart upload validation helpers,
thumbnail helpers + real `sharp`/`pdftoppm`/`ffmpeg` render tests (images, PDF, video,
short-video fallback, corrupt inputs), folder ZIP helpers, ZipService bounded concurrency
+ cancellation (real archiver), retention utils, MaintenanceService purge logic, CORS
allowlist parsing, search use case (kind/mime/date filters), tenant scoping logic, error
envelope (including malformed JSON and payload-too-large) and HTTP smoke routes without a
database.

The E2E smoke suites now live in [`scripts/smoke/`](./scripts/smoke/) and run via
`npm run smoke` (also in CI, see `.github/workflows/ci.yml`, with Postgres + MinIO + Redis
and the compiled `dist/index.js`). Suites cover Phase 0, Phase 1 (invitations/RBAC,
previews, search, folder ZIP incl. a ~5 MiB nested folder, public shares), multipart
uploads, share hardening/download limits/audit, image/PDF/video thumbnails, search
filters, and bounded ZIP extraction. The worker (`node dist/worker.js`) and maintenance
retention were also verified against seeded old rows; browser E2E verifies the explorer,
sharing, previews, thumbnails, multipart pause/resume/retry and sharing pages.

Security model, controls, known limitations and the production deployment checklist are
documented in [SECURITY.md](./SECURITY.md).

## Design decisions at a glance

- **TypeScript backend** with DDD layering reused from the `omni` patterns, `tsyringe` DI
  and Zod. Rust is reserved for future worker/hot-path services, not Phase 0.
- **Tenant isolation at the data-access layer**: an `AsyncLocalStorage` context plus a
  Prisma client extension automatically injects `workspaceId` into every tenant-scoped
  query; use cases never trust client-provided workspace ids beyond membership validation.
- **Storage abstraction**: one S3 driver works with MinIO (dev) and Cloudflare R2 (prod) by
  changing environment variables only.
- **Virtual folders + blobs + versions**: folders/files share `FileEntry`; content lives in
  content-addressed-by-upload `Blob`s; every content change appends a `FileVersion`.
- **Static web export**: the same Next.js build serves as a CDN-deployed SPA/PWA and as the
  Capacitor `webDir`, avoiding a duplicated mobile codebase.
- **Shared RBAC policy**: workspace role rules live in `@ulises/shared` so the API enforces
  and the web UI renders the same permissions.
- **Share links are bearer capabilities with hashed tokens**: the raw token is shown once;
  public endpoints resolve it to a `ShareLink` row, and password-protected shares exchange
  the password for a short-lived signed share-access token (separate JWT audience).
- **Streaming ZIPs**: folder downloads are assembled on the fly with `archiver`; a
  sequential pump opens one storage object stream at a time with backpressure — nothing
  is staged on API disk.
- **Rate limiting scales with Redis**: fixed-window limits use Redis (atomic Lua
  `INCR`+`PEXPIRE`) when `RATE_LIMIT_REDIS_URL` is set, with in-memory fallback; the same
  middleware powers auth, uploads, share unlock and public share routes.
- **Media thumbnails**: images via `sharp`, PDFs via `pdftoppm`, videos via `ffmpeg`
  (bundled static binary by default), all in the DB-backed worker; thumbnails are WebP
  stored per blob and exposed via short-lived presigned URLs.
- **Worker & maintenance**: a small DB-backed worker handles thumbnails + retention
  cleanup; it can run inside the API (default) or as a separate process (`worker.ts`) with
  atomic job claims and idempotent deletes.
- **PWA without a framework**: a small hand-written service worker caches the app shell
  and hashed static assets (network-first for navigations, never caching query-string URLs
  or cross-origin API/storage traffic).

See [ARCHITECTURE.md](./ARCHITECTURE.md) for details and [ROADMAP.md](./ROADMAP.md) for
what comes next.
