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
│  Auth · Workspace · Filesystem · PostgreSQL (Prisma 7)     │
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
│   ├── Workspace/          workspaces + memberships (roles OWNER/ADMIN/MEMBER)
│   └── Filesystem/         folders, files, blobs, versions, uploads, trash, quota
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
   `WorkspaceMember`, `Blob`, `FileEntry`, `UploadSession`.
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

FileVersion
  (fileId, version) unique
  blobId, createdBy, createdAt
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
- **Upload sessions** expire after 15 minutes; completion verifies the object exists via
  `HeadObject` and checks its real size matches the declared size.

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

### Download

`GET /files/:id/download` returns a presigned `GET` URL (10 minutes) with
`Content-Disposition: attachment` and the original name, so browser and mobile download
directly from storage.

### Deduplication

When the client supplies `sha256` on completion and a blob with that hash already exists in
the workspace, the API reuses the existing `Blob` row and removes the freshly uploaded
object instead of storing a duplicate. Hashing is optional; the web client computes it via
WebCrypto.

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

- **API (Jest, 40 tests)**: pure domain/application tests (path handling, file tree rules,
  cycle/collision guards, trash restore rules, etc.), Prisma tenant-extension tests, error
  envelope/middleware tests, and Supertest HTTP smoke tests with mocked use cases. No
  database required for `npm test`.
- **Shared (`node --test`)**: constants/contract sanity.
- The full flow was additionally verified end-to-end against the Docker stack (Postgres +
  MinIO) with a scripted smoke test and through the real browser UI.

## Known trade-offs / next steps

- Presigned URLs are used for single-object uploads (no multipart, no resumable uploads);
  `MAX_FILE_SIZE_BYTES` caps single files. Multipart/resumable uploads are a Phase 1 item.
- Search is a case-insensitive `contains` query over active names; full-text/content
  search needs Postgres indexes or an external index.
- The refresh flow stores tokens in `localStorage`; for higher-security deployments move
  refresh tokens to `HttpOnly` cookies once the API and web share an origin.
- Rate limiting and audit logging are not yet wired in.
- Folder download (zip streaming) and public share links are not yet implemented.
