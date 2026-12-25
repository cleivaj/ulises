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

## Phase 1 — Everyday cloud (in progress)

Shipped in the first Phase 1 milestone:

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
- [x] **Members & invitations** — invite links by email (hashed single-use token, 7-day
      expiry, revoke), OWNER/ADMIN/MEMBER enforcement via shared policy, last-OWNER guard,
      workspace rename and quota (OWNER only), members/settings UI, `/invite/` acceptance
      flow with `?next=` preservation. Remaining: transactional email delivery (Phase 3).
- [x] **Image/video/audio/PDF/text previews** — presigned inline URL endpoint + preview
      modal in the explorer. Remaining: server thumbnails/transcoding worker.
- [x] **Folder download as streaming ZIP** — authenticated `/files/:id/zip` and public
      shared-folder ZIP via `archiver`; explorer action + blob download.
- [x] **Search improvements** — kind filter, sort by name/updatedAt/size, asc/desc,
      offset pagination, `{ items, total, limit, offset }` contract and explorer controls.
      Remaining: date/mime filters, debounce/type-ahead, Postgres trigram index.
- [x] **PWA polish** — manifest, icons (any/maskable/apple/favicon), production service
      worker with offline app shell and static cache; query-string/API/storage traffic
      never cached.
- [x] **Rate limiting** — register+login, refresh and public share unlock per IP with
      `RateLimit-*`/`Retry-After`; unit tested. Upload endpoints (presign/parts/complete/
      abort) limited to 600/15 min. Remaining: Redis store for multi-instance deployments,
      broader input-hardening review.
- [x] **Server-side image thumbnails** — async worker backed by a DB job state on
      `Blob` (atomic claim, notify + 3s polling, stale-`PROCESSING` recovery, 3 attempts),
      `sharp` renders 400px WebP with EXIF rotation and no upscaling, presigned
      `GET /files/:id/thumbnail`, dedupe/version reuse, thumbnail cleanup on permanent
      delete, explorer row thumbnails with polling/fallback. Remaining: video/PDF
      thumbnails and a dedicated worker process.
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

Still open in Phase 1:

- [ ] **Media transcoding / video & PDF thumbnails** (queues/interfaces already ready for
      a heavier worker)
- [ ] **Remaining hardening**: Redis-backed rate limiting for multi-instance deployments,
      broader security review

## Phase 2 — Sync & desktop

- [ ] **Desktop app** (Tauri 2) wrapping the same static web bundle with native
      filesystem integration (drag & drop, open-in-place)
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
