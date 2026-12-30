# E2E smoke tests

Scripted end-to-end tests that run against a **real running API + Postgres + MinIO**
(and treat Redis/ffmpeg/poppler as optional/required per script). Each script registers
its own fresh users/workspaces, so they can be run repeatedly on a dev database.

## Prerequisites

- API running (`npm run dev:api`, or the built `node apps/api/dist/index.js`) with the
  thumbnail worker enabled (default) and `ffmpeg` + `pdftoppm` (`poppler-utils`) on `PATH`.
- Postgres + MinIO from `docker compose up -d` (the Phase 1 script expires a share via
  `docker exec ulises-postgres psql`; override with `SMOKE_PSQL_CMD` if needed).
- `unzip` CLI (used by `zip-big.mjs`).
- `sharp` (already installed as an API dependency) is used by scripts to generate images.

## Run everything

```bash
npm run smoke
```

Each suite is independent and can be run on its own:

```bash
node scripts/smoke/phase0.mjs
node scripts/smoke/phase1.mjs
node scripts/smoke/folder-shares.mjs
node scripts/smoke/multipart.mjs
node scripts/smoke/share-hardening.mjs
node scripts/smoke/thumbnails.mjs
node scripts/smoke/media-thumbnails.mjs
node scripts/smoke/search.mjs
node scripts/smoke/zip-big.mjs
```

## Environment variables

| Variable | Default | Description |
| --- | --- | --- |
| `API_URL` | `http://localhost:3001/api/v1` | Base URL of the API under test |
| `SMOKE_PSQL_CMD` | `docker exec ulises-postgres psql -U ulises -d ulises` | Command used by `phase1.mjs` to expire a share directly in Postgres |

## Coverage

| Script | What it verifies |
| --- | --- |
| `phase0.mjs` | Register/login/refresh rotation/logout, workspaces, folders, presign → PUT → complete, versions, rename/move/cycle guards, search, trash/restore/permanent delete, quota/usage, workspace context errors |
| `phase1.mjs` | Invitations + RBAC + workspace settings, previews, search sorting/kind/pagination, folder ZIP, public file/folder shares (password, expiry, revocation, subtree isolation) |
| `folder-shares.mjs` | Folder ACLs: private by default, owner-only sharing, viewer read-only, editor mutations, nested shares, revocation, member removal |
| `multipart.mjs` | Multipart uploads: out-of-order parts, missing part retry, version v2, dedupe, abort, cross-tenant isolation |
| `share-hardening.mjs` | View-only links, `maxDownloads` (ZIP counts as one), 410/403 errors, audit events (UNLOCK/UNLOCK_FAILED/VIEW/DOWNLOAD/ZIP), access control on events |
| `thumbnails.mjs` | Image thumbnails: dimensions, WebP output, no upscale, corrupt → FAILED, dedupe reuse, new version, trash/restore, non-media → NONE |
| `media-thumbnails.mjs` | PDF thumbnails (`pdftoppm`) and video thumbnails (`ffmpeg`), corrupt video → FAILED |
| `search.mjs` | `mime` prefix filter, `modifiedAfter`/`modifiedBefore`, combined filters, pagination, invalid input → 400 |
| `zip-big.mjs` | ~5 MiB nested folder ZIP streamed, extracted with `unzip`, per-file SHA-256 match |

These same suites run in CI (`.github/workflows/ci.yml`) against the compiled
`dist/index.js` API with Redis rate limiting enabled.
