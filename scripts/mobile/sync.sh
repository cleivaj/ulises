#!/usr/bin/env bash
# Reconstrói o export web apontado ao domínio público e sincroniza o projeto
# Capacitor Android (cria apps/mobile/android se ainda não existir).
#
# Domínio: 1º argumento > variável FRONT_URL > linha FRONT_URL do .env da raiz.
# Uso local:  npm run mobile:sync
# Uso CI:     FRONT_URL=https://ulises.cleiva.dev bash scripts/mobile/sync.sh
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

echo "==> Capacitor: sincronizar Android"
cd "$ROOT/apps/mobile"
if [ ! -d android ]; then
  echo "==> apps/mobile/android não existe; a criar com 'cap add android'"
  npx cap add android
fi
npx cap sync android
cd "$ROOT"
node scripts/mobile/patch-android.mjs
