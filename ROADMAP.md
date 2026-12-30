# Roadmap

Ulises ships in vertical slices: each phase leaves a working client against a real API.

## Phase 0 — Foundation (done)

- [x] npm-workspaces monorepo (`apps/api`, `apps/web`, `apps/mobile`, `packages/shared`)
- [x] Olimpo API in Express 5 + TypeScript with DDD layering and `tsyringe` DI
- [x] Prisma 7 + PostgreSQL 16 (Docker Compose on port 5433), initial migration
- [x] Auth: register (auto personal workspace), login, 15-min JWT access, rotating opaque
      refresh tokens with reuse detection, logout
- [x] Workspaces with roles (OWNER/ADMIN/MEMBER); tenant isolation enforced through
      `AsyncLocalStorage` + Prisma client extension
- [x] Filesystem model: virtual folders, blobs, file versions, soft delete (trash) with
      subtree restore, permanent delete with orphan-blob cleanup, storage quota and usage
- [x] Ítaca storage abstraction over S3 API: MinIO in dev, Cloudflare R2-ready; presigned
      upload/download; `HeadObject` verification; optional SHA-256 dedupe
- [x] Shared contracts package (`@ulises/shared`)
- [x] Web client: static-export Next.js 16 SPA with auth, workspace switcher, explorer,
      search, uploads with progress + drag & drop, rename/move, versions, trash, usage
- [x] Mobile: Capacitor 9 shell wrapping the web export (no duplicated UI)
- [x] Jest test suite (40 tests), shared tests, end-to-end smoke verification, docs
- [x] Docker Compose: Postgres 16 + MinIO (community mirror) with bucket bootstrap

## Phase 1 — Everyday cloud (done)

Phase 1 is complete. Shipped across milestones:

- [x] **Public share links** — file/folder, expiry or never, optional bcrypt password,
      copy-once link with hashed token, access count, revocation, trashed-entry hiding,
      subtree-scoped browsing/downloads, public `/share/` viewer (download, folder
      navigation, ZIP).
- [x] **Share-link hardening** — view-only folder links (`allowDownload: false`),
      per-link download limits (`maxDownloads`, atomic counter; ZIP counts as one),
      `410 SHARE_DOWNLOAD_LIMIT_REACHED` / `403 SHARE_DOWNLOAD_DISABLED`, public viewer
      shows remaining downloads and blocks the UI when exhausted, audit trail
      (`ShareAccessLog`: UNLOCK, UNLOCK_FAILED, VIEW, DOWNLOAD, ZIP with IP/user-agent),
      owner-only `GET /files/:id/shares/:shareId/events` and an Activity panel in the
      share modal. Verified via smoke tests and browser E2E.
- [x] **Folder-level workspace permissions** — folders private to their creator by
      default; owners share any folder with specific workspace members as VIEWER or
      EDITOR (applies to the whole subtree), manage/revoke access from the explorer, and
      workspace non-members/removal clean up shares. Search, trash, uploads, versions,
      ZIP, previews and public share links all enforce the effective access role.
- [x] **Members & invitations** — invite links by email (hashed single-use token, 7-day
      expiry, revoke), OWNER/ADMIN/MEMBER enforcement via shared policy, last-OWNER guard,
      workspace rename and quota (OWNER only), members/settings UI, `/invite/` acceptance
      flow with `?next=` preservation. Remaining: transactional email delivery (Phase 3).
- [x] **Image/video/audio/PDF/text previews** — presigned inline URL endpoint + preview
      modal in the explorer. Remaining: server thumbnails/transcoding worker.
- [x] **Folder download as streaming ZIP** — authenticated `/files/:id/zip` and public
      shared-folder ZIP via `archiver`; explorer action + blob download.
- [x] **Search improvements** — kind filter, MIME prefix filter (images/video/audio/PDF/
      text/ZIP), date range (`modifiedAfter`/`modifiedBefore` + explorer “last 24h/7d/30d/
      90d”), sort by name/updatedAt/size, asc/desc, offset pagination,
      `{ items, total, limit, offset }`, 400 ms type-ahead debounce (Enter still fires
      immediately) and `pg_trgm` GIN index on `FileEntry.name`.
- [x] **PWA polish** — manifest, icons (any/maskable/apple/favicon), production service
      worker with offline app shell and static cache; query-string/API/storage traffic
      never cached.
- [x] **Rate limiting (incl. Redis)** — register+login 60, refresh 120, share unlock 20,
      uploads 600 and public share routes 2000 per 15 min per IP with `RateLimit-*`/
      `Retry-After`; `RedisRateLimitStore` (atomic Lua `INCR`+`PEXPIRE`, scoped keys) when
      `RATE_LIMIT_REDIS_URL` is set (Docker Compose Redis on :6380), with in-memory
      fallback on Redis errors. Unit tested (memory/Redis/fallback) and live-verified with
      429 at request 61 against Redis.
- [x] **Server-side thumbnails (image, PDF, video)** — async worker backed by a DB job
      state on `Blob` (atomic claim, notify + 3s polling, stale-`PROCESSING` recovery,
      3 attempts), `sharp` renders 400px WebP with EXIF rotation/no upscaling, PDFs via
      `pdftoppm` (first page) and videos via `ffmpeg` (bundled static binary by default,
      frame at 1s with fallback), presigned `GET /files/:id/thumbnail`, dedupe/version
      reuse, thumbnail cleanup on permanent delete, explorer row thumbnails with
      polling/fallback. Bounded source sizes (32 MiB image/PDF, 512 MiB video). Verified
      with render tests and E2E smoke for PDF/video/corrupt media.
- [x] **Multipart uploads for large files** — files above 8 MiB use S3 multipart (8 MiB
      parts, up to 50 part URLs per presign request, 24h session), server-side `ListParts`
      validation of presence/sizes before `CompleteMultipartUpload`, status endpoint for
      resume, abort endpoint, new versions and optional SHA-256 dedupe. Web explorer:
      pause/resume, cancel, retry with reconciliation of uploaded parts, progress and
      transient-failure recovery. Verified with scripted tests (out-of-order parts,
      missing part, abort, dedupe, cross-tenant isolation) and browser pause/resume/retry
      after a storage outage.
      Remaining: part-level parallelism, cross-reload resume (File System Access API /
      desktop), bucket lifecycle rule for orphaned multipart uploads (documented).

- [x] **Worker & hardening** — dedicated `worker.ts` entrypoint (`dev:worker` /
      `start:worker`) running thumbnails + maintenance without HTTP; API flags
      `THUMBNAIL_WORKER_ENABLED=false` / `MAINTENANCE_ENABLED=false`; `MaintenanceService`
      purges `ShareAccessLog` older than `AUDIT_RETENTION_DAYS` (default 90) and expired
      `PENDING` upload sessions older than `UPLOAD_SESSION_RETENTION_DAYS` (default 7) on
      start and every 6h (idempotent, multi-instance safe; verified against seeded old
      rows); ZIP streaming bounded to one storage stream open at a time with cancellation
      (unit tested + 5 MiB nested ZIP end-to-end); optional `CORS_ORIGINS` allowlist;
      production build copies the Prisma-generated client into `dist/` so
      `node dist/index.js` / `dist/worker.js` work without ts-node.

- [x] **Security review & hardening** — written in [`SECURITY.md`](./SECURITY.md) with
      auth/RBAC/tenant/share/storage/rate-limit/input controls, known limitations and a
      production deployment checklist. Concrete fixes: `400 INVALID_BODY` for malformed
      JSON, `413 PAYLOAD_TOO_LARGE` for oversized bodies, global public-share route rate
      limit, `credentials: false` on CORS, `CORS_ORIGINS` allowlist + production warning,
      security-headers HTTP tests.
- [x] **Repo smoke suite & CI** — all E2E smoke scripts moved to `scripts/smoke/`
      (`npm run smoke`, 8 suites incl. media thumbnails, search filters, ~5 MiB ZIP),
      self-contained fixtures; GitHub Actions CI (`.github/workflows/ci.yml`) starts
      Postgres + MinIO + Redis, builds `dist/`, applies migrations, runs typecheck, 100
      unit tests and the full smoke suite with Redis rate limiting enabled.

### Deferred beyond Phase 1 (not blockers; tracked in Phase 2/3)

- **Media transcoding** (adaptive video/audio variants, HLS) — current previews play the
  stored original when supported by the browser; thumbnails already cover video/PDF.
- **Folder listing pagination / virtualized lists** for very large directories (API
  returns all children today).
- **Multipart polish**: parallel part uploads, cross-reload resume, bucket lifecycle rule
  provisioning.
- **PWA offline writes / file cache** beyond the app shell.
- **Email delivery** (verification, password reset, invitations, share notifications) —
  waiting for mailbox/provider setup; invite links already work manually.
- **Search “load more”** in the web UI (backend `offset` already exists) and file-content
  full-text search.
- **General workspace audit feed / observability / deployment artifacts** (Dockerfiles,
  metrics, request IDs) — Phase 3, next up together with hosting.

## Mobile v0.3 — complete file manager (done)

- [x] Android APK via GitHub Actions (rolling `android-latest` + versioned releases)
- [x] Stable release signing + automatic update check (`/mobile/latest`) without Play Store
- [x] Safe-area/edge-to-edge SystemBars
- [x] Hybrid Cloud + Local explorer with All files access (internal + SD)
- [x] Local↔Cloud transfers (single/multipart streaming uploads, recursive folder
      upload/download), copy/move local & server-side Cloud copy, ZIP create/extract,
      native share sheet, open-with, recursive local search, favorites/recents
- [x] Intent filters `*/*` + directories so Ulises can be selected as default file
      manager where Android/OEM allows
- [x] Mobile offline cache/pin (pinned files/folders in app-private storage,
      offline viewer in sidebar, offline upload/download persistent queues)
- [x] Mobile background native transfers (WorkManager queue with token refresh)
- [x] Desktop auto-update check via Express (`/desktop/latest` + `/desktop/appimage`)
- [ ] Mobile automatic folder backup (pending by request)

## Phase 2 — Sync & desktop

- [ ] **Media transcoding & larger-folder UX**: adaptive video/audio variants (worker),
      folder listing pagination / load more, upload part parallelism & cross-reload resume
- [x] **Desktop app** (Tauri 2, v0.7.0) wrapping the same static web bundle with
      native filesystem integration via Rust commands (Home/Computer roots, local
      browse/copy/move/delete/search/ZIP, streaming upload/download, offline pin,
      PDF in-app via poppler, open with system apps, save blobs to ~/Downloads)
- [ ] **Sync engine** (Rust CLI/daemon): local folder ↔ workspace, delta sync via
      content hashes, conflict copies, retry/backoff
- [ ] **Chunked/deduplicated storage** for large files (content-defined chunking) and
      server-side copy for moves
- [ ] **Audit log** (workspace activity feed) and file activity history
- [ ] **Trash auto-purge** (policy job) and quota grace behaviour

## Phase 3 — SaaS readiness

- [ ] **Billing**: plans and quotas (Stripe), per-workspace storage limits, soft-limit
      warnings and upgrade prompts
- [ ] **Email**: verification, password reset, invitations, share notifications
- [ ] **OAuth / SSO** login (Google, GitHub; enterprise SAML later)
- [ ] **Observability**: structured logs, request ids, metrics, error tracking, health/
      readiness probes for API + storage
- [ ] **Deployment**: container images, reverse proxy config, migrations on deploy
      (`prisma migrate deploy`), R2 production setup + CORS runbook, backups for Postgres
      and bucket lifecycle rules
- [ ] **Abuse & compliance**: legal holds, export/delete workspace (GDPR), file type
      scanning hooks

## Phase 4 — Scale & collaboration

- [ ] Realtime collaboration signals (presence, folder change subscriptions)
- [ ] Full-text content indexing (documents) with isolated worker
- [ ] Mobile native features (share sheet, background upload, biometric lock) via
      Capacitor plugins
- [ ] Multi-region / storage tiering (hot R2 + cold archive), CDN-signed public delivery
- [ ] Offline-first mobile cache and conflict resolution

## Engineering guardrails

- Tenant scoping stays in the data-access layer; new tenant tables must be added to the
  Prisma extension and covered by a test.
- Every new module follows `domain` / `application` / `infrastructure` / `presentation`.
- Use cases return shared DTOs from `@ulises/shared`; web and API must build together.
- New storage behavior must remain S3-compatible (no MinIO-only APIs).
- Keep `npm run build`, `npm run typecheck`, and `npm test` green before each phase exit.
