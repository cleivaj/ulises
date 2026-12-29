#!/usr/bin/env bash
# Sobe a stack de produção (PC + Cloudflare Tunnel) de forma reprodutível:
#   1. compila o export estático do web com o domínio de FRONT_URL;
#   2. constrói a imagem da API/worker;
#   3. arranca Postgres + Redis e aplica migrações Prisma;
#   4. arranca API, worker, Caddy e cloudflared.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"

if [ ! -f .env ]; then
  echo "Falta o ficheiro .env na raiz. Copia .env.prod.example para .env e preenche os valores."
  echo "  cp .env.prod.example .env"
  exit 1
fi
if [ ! -f apps/api/.env ]; then
  echo "Falta apps/api/.env (credenciais R2: STORAGE_*)."
  exit 1
fi

FRONT_URL="$(grep -E '^FRONT_URL=' .env | head -1 | cut -d= -f2- | tr -d '\"')"
if [ -z "${FRONT_URL:-}" ]; then
  echo "FRONT_URL não está definido em .env"
  exit 1
fi
DOMAIN="${FRONT_URL#https://}"
DOMAIN="${DOMAIN#http://}"
DOMAIN="${DOMAIN%%/*}"

COMPOSE=(docker compose -f docker-compose.prod.yml)

echo "==> 1/5 Compilar web para https://${DOMAIN}"
bash scripts/deploy/build-web.sh "${DOMAIN}"

echo "==> 2/5 Construir imagem da API/worker"
"${COMPOSE[@]}" build api

echo "==> 3/5 Arrancar Postgres e Redis"
"${COMPOSE[@]}" up -d --wait postgres redis

echo "==> 4/5 Aplicar migrações Prisma"
"${COMPOSE[@]}" run --rm --no-deps --entrypoint npx api prisma migrate deploy

echo "==> 5/5 Arrancar API, worker, Caddy e cloudflared"
"${COMPOSE[@]}" up -d
"${COMPOSE[@]}" ps
echo
echo "Stack pronta. Testa localmente:"
echo "  curl -fsS http://127.0.0.1:8080/api/v1/health"
echo "  curl -fsS -o /dev/null -w '%{http_code}\\n' http://127.0.0.1:8080/"
echo "E publicamente: ${FRONT_URL}"
