# Imagem de produção da API Olimpo + worker.
#   build context: raiz do repositório
#   dockerfile: apps/api/Dockerfile
#   uso: CMD predefinido é a API (`node dist/index.js`); o serviço worker
#        usa `command: ["node", "dist/worker.js"]`.
FROM node:24-bookworm-slim

# poppler-utils fornece `pdftoppm` para thumbnails de PDF.
# O `ffmpeg` vem do pacote npm @ffmpeg-installer/ffmpeg (binário estático).
# Prisma/migrações e CLI ficam na imagem (não fazemos prune) para permitir
# `npx prisma migrate deploy` num contentor one-off.
RUN apt-get update \
  && apt-get install -y --no-install-recommends poppler-utils ca-certificates \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /repo

# Manifestos primeiro para aproveitar a cache do Docker.
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/mobile/package.json apps/mobile/

RUN npm ci

COPY packages/shared packages/shared
COPY apps/api apps/api

# Build do shared + API (prisma generate, tsc, cópia do cliente gerado para dist).
# DATABASE_URL é só um placeholder de build: o prisma.config.ts exige a variável
# mesmo para `prisma generate`; em runtime o compose fornece a URL real.
RUN npm run build:shared \
  && DATABASE_URL="postgresql://build:build@localhost:5432/build?schema=public" \
     npm run build -w @ulises/api

ENV NODE_ENV=production
WORKDIR /repo/apps/api
USER node
EXPOSE 3001
CMD ["node", "dist/index.js"]
