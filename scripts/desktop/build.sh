#!/usr/bin/env bash
# Compila a app desktop Tauri 2 (Linux AppImage + .deb por omissão).
# Requer: Node 24, Rust/Cargo, webkit2gtk-4.1, gtk3, libsoup3, poppler-utils.
# Uso: npm run desktop:build
#      FRONT_URL=https://ulises.cleiva.dev bash scripts/desktop/build.sh --bundles appimage
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"

bash scripts/desktop/sync.sh

cd apps/desktop
npx tauri build "$@"
