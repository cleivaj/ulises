#!/usr/bin/env bash
# Compila o export web apontado ao domínio público (frontendDist do Tauri).
# Uso: npm run desktop:sync
#      FRONT_URL=https://ulises.cleiva.dev bash scripts/desktop/sync.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"

FRONT_URL="${1:-${FRONT_URL:-}}"
if [ -z "${FRONT_URL:-}" ] && [ -f .env ]; then
  FRONT_URL="$(grep -E '^FRONT_URL=' .env | head -1 | cut -d= -f2- | tr -d '"')"
fi
if [ -z "${FRONT_URL:-}" ]; then
  echo "FRONT_URL não definido (argumento, variável de ambiente ou .env da raiz)." >&2
  exit 1
fi

DOMAIN="${FRONT_URL#https://}"
DOMAIN="${DOMAIN#http://}"
DOMAIN="${DOMAIN%%/*}"

bash scripts/deploy/build-web.sh "${DOMAIN}"

echo "==> Tauri desktop: frontendDist = apps/web/out ($DOMAIN)"
ls -la apps/web/out/index.html
