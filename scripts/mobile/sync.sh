#!/usr/bin/env bash
# Reconstrói o export web apontado ao domínio público (FRONT_URL do .env) e
# sincroniza-o com o projeto Capacitor (apps/mobile).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"

if [ ! -f .env ]; then
  echo "Falta o .env da raiz (FRONT_URL). Copia .env.prod.example para .env." >&2
  exit 1
fi

FRONT_URL="$(grep -E '^FRONT_URL=' .env | head -1 | cut -d= -f2- | tr -d '"')"
if [ -z "${FRONT_URL:-}" ]; then
  echo "FRONT_URL não definido no .env da raiz" >&2
  exit 1
fi

DOMAIN="${FRONT_URL#https://}"
DOMAIN="${DOMAIN#http://}"
DOMAIN="${DOMAIN%%/*}"

bash scripts/deploy/build-web.sh "${DOMAIN}"

echo "==> cap sync (apps/mobile)"
cd "$ROOT/apps/mobile"
npx cap sync
