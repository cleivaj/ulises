#!/usr/bin/env bash
# Compila o export estático do web apontado ao domínio público.
# Uso: bash scripts/deploy/build-web.sh ulises.cleiva.dev
set -euo pipefail

DOMAIN="${1:-${PUBLIC_DOMAIN:-}}"
if [ -z "$DOMAIN" ]; then
  echo "Uso: bash scripts/deploy/build-web.sh <dominio>   (ex.: ulises.cleiva.dev)"
  exit 1
fi

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"

# @ulises/shared tem de estar compilado antes do build do web (CI/fresh clone).
npm run build:shared

API_URL="https://${DOMAIN}/api/v1"
FRONT_URL="https://${DOMAIN}"
echo "A compilar apps/web com NEXT_PUBLIC_API_URL=${API_URL} NEXT_PUBLIC_FRONT_URL=${FRONT_URL}"
NEXT_PUBLIC_API_URL="${API_URL}" NEXT_PUBLIC_FRONT_URL="${FRONT_URL}" npm run build -w @ulises/web
