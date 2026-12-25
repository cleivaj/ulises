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

## Phase 1 — Everyday cloud

- [ ] **Multipart / resumable uploads** (S3 multipart + client chunking) and upload pause/
      retry; raise `MAX_FILE_SIZE_BYTES`
- [ ] **Folder download** as streaming zip (server worker or client-side zip)
- [ ] **Image/pdf preview** and thumbnail generation (Rust worker or Node worker with
      queue — first real async workload)
- [ ] **Public share links** (time-limited, password-optional, scoped to file/folder) with
      a share-audit trail
- [ ] **Members & invitations**: invite by email, roles ADMIN/MEMBER enforcement, workspace
      settings (name, quota)
- [ ] **Search improvements**: filters (kind, date, mime), sorting, debounce in UI,
      Postgres trigram index for names
- [ ] **PWA polish**: installable manifest, icons, offline shell via service worker
- [ ] **Rate limiting** on auth/upload endpoints, input hardening pass, security headers review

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
