# Hosting runbook (PC pessoal + Cloudflare Tunnel + R2)

Produção do Ulises em casa, para uso pessoal/familiar:

```
Browser / App Capacitor
   │  HTTPS
   ▼
Cloudflare Edge (https://ulises.cleiva.dev)
   │  Cloudflare Tunnel (cloudflared; outbound-only, sem portas abertas)
   ▼
Caddy 127.0.0.1:8080  (contentor ulises-prod-caddy)
   ├── /api/*  → api:3001   (Olimpo)
   └── resto   → apps/web/out (export estático do Next)
           │
           ├── postgres + redis (rede interna Docker, sem portas publicadas)
           ├── worker (thumbnails + manutenção)
           └── Cloudflare R2 (ficheiros/thumbnails via presigned URLs)
```

- **Domínio:** `ulises.cleiva.dev` (DNS CNAME criado pelo Cloudflare Tunnel).
- **Túnel:** `ulises` na Zero Trust; Public Hostname tem de apontar para
  **`http://localhost:8080`** (HTTP, não HTTPS — o Caddy interno não tem TLS).
- **Storage:** bucket R2 `ulises`; credenciais em `apps/api/.env` (`STORAGE_*`).
- **Segredos de produção:** `.env` na raiz (gitignored, `chmod 600`) com
  `POSTGRES_PASSWORD`, `REDIS_PASSWORD`, `PROD_JWT_SECRET`, `FRONT_URL`,
  `CORS_ORIGINS`, `TUNNEL_TOKEN`. Modelo em `.env.prod.example`.

## Ficheiros

| Ficheiro | Função |
| --- | --- |
| `docker-compose.prod.yml` | Stack de produção (projeto Compose `ulises-prod`, isolado do dev) |
| `deploy/Caddyfile` | Caddy interno: `/api/*` → API, restante → `apps/web/out` |
| `apps/api/Dockerfile` | Imagem da API/worker (Node 24, poppler-utils, ffmpeg via `@ffmpeg-installer`) |
| `scripts/deploy/build-web.sh <domínio>` | Compila o web com `NEXT_PUBLIC_API_URL=https://<domínio>/api/v1` |
| `scripts/deploy/up.sh` | Deploy completo: web + imagem + migrações + up |
| `scripts/mobile/sync.sh` | Recompila web para o domínio e faz `cap sync` |
| `scripts/mobile/build-apk.sh` | Compila `app-debug.apk` (requer Android SDK) |

## Operação diária (scripts em `~/scripts`)

```bash
~/scripts/ulises-start.sh     # ligar tudo (espera que a API fique healthy)
~/scripts/ulises-stop.sh      # parar (preserva dados)
~/scripts/ulises-restart.sh   # reiniciar
~/scripts/ulises-status.sh    # contentores + checks local e público
~/scripts/ulises-logs.sh      # logs em follow (ou: ulises-logs.sh api 200)
~/scripts/ulises-deploy.sh    # após alterações de código (rebuild + migrações)
```

Os contentores têm `restart: unless-stopped` e o Docker está `enabled` no systemd:
num arranque normal do PC a stack deve voltar sozinha. Os scripts servem para
controlo manual e recuperação.

> **Nota:** os scripts `~/scripts/ulises-*.sh` são locais desta máquina (não
> versionados no repositório). Este runbook é a referência para os recriar.

## Registo e convites (cloud privada)

Em produção o **registo público está desligado** (`REGISTRATION_ENABLED=false` no
`.env` da raiz). Só é possível criar conta com um **convite válido** emitido por um
OWNER/ADMIN autenticado do workspace (Members → Invite people); o token do convite
tem de corresponder ao email convidado:

- `POST /api/v1/auth/register` sem convite → `403 REGISTRATION_DISABLED`
- com convite válido (`inviteToken`) e email certo → cria conta; depois o convite é
  aceite em `/invite/?token=…`
- a página `/register/` mostra “Registration is closed” e `/login/` esconde o link
  “Create an account” (exceto quando vem de um link de convite)
- `GET /api/v1/auth/config` (público) expõe `{ registrationEnabled }`

Em desenvolvimento (`apps/api/.env.example`) o default é `true` para permitir
registos livres nos testes/smoke. Em CI os smoke tests correm com o default true.

A base de dados de produção foi povoada com o utilizador real de dev
(`web@cleiva.dev`, workspace `cleiva`, OWNER, quota 1 TiB); os restantes utilizadores
de dev eram contas de smoke tests e não foram copiados.

## Atualizar a aplicação (após alterações no código)

```bash
cd ~/Documentos/Code/ulises
git pull                                   # se aplicável
~/scripts/ulises-deploy.sh                 # compila web+imagem, migra, sobe
~/scripts/ulises-status.sh
```

`up.sh` usa `FRONT_URL` do `.env` para recompilar o web; as migrações correm via
`prisma migrate deploy` na imagem construída.

## Backup da base de dados

Os ficheiros estão no R2 (durável); a base de dados (utilizadores, árvore de
ficheiros, versões, partilhas, logs) está no volume `ulises-prod_ulises_prod_pgdata`.

```bash
# dump comprimido para ~/backups
mkdir -p ~/backups
docker exec ulises-prod-postgres pg_dump -U ulises -d ulises -Fc \
  > ~/backups/ulises-$(date +%Y%m%d-%H%M%S).dump

# restaurar (exemplo, para uma base vazia):
# docker exec -i ulises-prod-postgres pg_restore -U ulises -d ulises --clean --if-exists \
#   < ~/backups/ulises-....dump
```

Guarda cópias também fora do PC (por exemplo no próprio R2, noutro bucket
privado) e testa um restauro de vez em quando.

## Cloudflare (dashboard) — configuração necessária

### Tunnel
1. Zero Trust → Networks → Tunnels → `ulises` → **Public Hostname**
2. `Subdomain: ulises`, `Domain: cleiva.dev`, `Path:` vazio
3. `Service: HTTP` → `URL: localhost:8080`
4. Guardar. O DNS fica `CNAME ulises.cleiva.dev → <UUID>.cfargotunnel.com`
   (proxied; não usar registo A para o IP de casa).

### R2 (bucket `ulises`)
- **CORS** (Settings → CORS Policy): origens `https://ulises.cleiva.dev`,
  `https://localhost` (Android Capacitor), `capacitor://localhost` (iOS),
  `http://localhost`; métodos `GET`, `PUT`, `HEAD`; AllowedHeaders `Content-Type`;
  ExposeHeaders `ETag`.
  (Pode ser aplicada via S3 `PutBucketCorsCommand` com as credenciais R2; foi o
  que fizemos.)
- **Object lifecycle rule:** abortar uploads multipart incompletos após 1 dia.
- Token R2 com Object Read & Write restrito ao bucket `ulises`.

### CORS da API
`CORS_ORIGINS` no `.env` da raiz inclui:
`https://ulises.cleiva.dev,https://localhost,capacitor://localhost,http://localhost`
(web + app Android/iOS + dev local). Depois de alterar: `~/scripts/ulises-start.sh`
ou `docker compose -f docker-compose.prod.yml up -d api`.

## Mobile (Capacitor / APK)

A APK é compilada no **GitHub Actions** (`.github/workflows/mobile-build.yml`),
sem precisar de Android Studio na máquina local — o projeto `apps/mobile/android` é
gerado no runner, o web é compilado com `FRONT_URL` (`https://ulises.cleiva.dev` ou
repository variable `ULISES_FRONT_URL`) e o Gradle produz a APK.

```text
Actions → "Mobile build (Android APK)" → Run workflow
  (ou push para main/master; tags v* e "publish_release" criam GitHub Release)
→ artifact `ulises-android` (dist/Ulises.apk, dist/Ulises-<versão>.apk, dist/latest.json)
→ release rolling `android-latest` (link fixo do botão de download)
```

O workflow corre `npm ci`, instala Android SDK API 37 + build-tools 37.0.0 (mesmo
esquema do `omni_apk`), executa `scripts/mobile/sync.sh`, compila com
`./gradlew assembleRelease` (se houver secrets de assinatura) ou `assembleDebug`
(fallback) e publica `latest.json` com versão/build para a app detetar updates.

### Versão e atualizações automáticas

A versão vive nos `package.json` do monorepo (`npm run version:bump -- patch|minor|major|x.y.z`
atualiza raiz, `apps/*`, `packages/*` e `package-lock.json`). O Android deriva
`versionName` dessa versão e `versionCode = major*1_000_000 + minor*1_000 + patch`
(`scripts/mobile/android-version.mjs`); o `patch-android.mjs` aplica isso ao
`build.gradle` gerado no `sync.sh`.

Dentro da app Android, `MobileUpdatePrompt` consulta `GET /api/v1/mobile/latest`
ao abrir e ao voltar do background (e a cada 30 min). A APK é descarregada do
próprio domínio (`GET /api/v1/mobile/apk`, servido pelo Express com cache em
memória da release GitHub) — o telemóvel nunca precisa de login do GitHub. Se o `versionCode` da
release `android-latest` for maior que o instalado, aparece um banner com
"Download update" (abre o APK no browser do sistema para instalar por cima).

### Assinatura estável (necessária para atualizar sem desinstalar)

O Android só aceita instalar uma APK por cima de outra se tiver a **mesma
assinatura**. Gera uma keystore local (fora do repo, chmod 600) e adiciona 4
secrets no GitHub (Settings → Secrets and variables → Actions):

```bash
bash scripts/mobile/create-keystore.sh
# adicionar:
#   ANDROID_KEYSTORE_BASE64   (conteúdo de ~/.config/ulises/android-release.keystore.b64)
#   ANDROID_KEYSTORE_PASSWORD (linha no ~/.config/ulises/android-release.env)
#   ANDROID_KEY_ALIAS
#   ANDROID_KEY_PASSWORD
```

Com os secrets definidos o workflow compila release assinado (`Ulises-0.1.1.apk`);
sem eles compila debug (`Ulises-0.1.1-debug.apk`). Ao mudar de debug para
assinatura estável (ou entre debug builds de runners diferentes) é preciso
desinstalar a app uma vez; depois todas as atualizações instalam por cima.

Para criar uma release versionada: `npm run version:bump -- patch` (ou minor) →
commit → `git tag v0.1.1 && git push origin main --tags`. O workflow valida que a
tag `vX.Y.Z` coincide com a versão do `package.json`.

### Compilar localmente (opcional, sem Android Studio)

Precisas apenas de **JDK 21** + **Android command-line tools** (não é obrigatório o
IDE). O `scripts/mobile/build-apk.sh` deteta `~/Android/Sdk` e `~/android-studio/jbr`
(ou `JAVA_HOME`). Se preferires o IDE: descarrega o tar.gz de
https://developer.android.com/studio, extrai para `~/android-studio` e abre uma vez
para instalar o SDK (o Java 27 do sistema não é recomendado para Gradle/AGP).

```bash
npm run add:android -w @ulises/mobile   # só se apps/mobile/android não existir
npm run mobile:sync                     # = scripts/mobile/sync.sh (web prod + cap sync)
bash scripts/mobile/build-apk.sh        # assembleDebug → app-debug.apk
adb install -r apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk
```

O web deteta a plataforma nativa (`apps/web/src/lib/platform.ts`): downloads e PDF
abrem no browser do sistema (`@capacitor/browser`); ZIPs/blobs na app são gravados
na cache e abertos na share sheet (`@capacitor/filesystem` + `@capacitor/share`).
As safe areas Android são tratadas pelo plugin core `SystemBars` (`insetsHandling:
"css"` + variáveis `--safe-top/--safe-bottom` em `globals.css`). O service worker
PWA fica desligado dentro da app nativa. A APK v0.8.0 é **Híbrida + offline + PDF in-app (Cloud/Local/Offline) + share sheet + perfil/tema**:
o plugin nativo `LocalFiles` (`apps/mobile/native/android/LocalFilesPlugin.java`,
copiado/registado pelo `patch-android.mjs`) usa **All files access**
(`MANAGE_EXTERNAL_STORAGE`) para listar automaticamente armazenamento interno e
cartões SD, gerir ficheiros locais (criar/renomear/apagar), fazer upload
Local → Cloud em streaming e **Save to device** Cloud → Local. O
`patch-android.mjs` também adiciona intent filters `ACTION_VIEW` para pastas e
ficheiros para o Ulises aparecer em “Abrir com” (o Android não permite forçar
uma app de terceiros como gestor de ficheiros universal/substituir o DocumentsUI;
o utilizador ativa “All files access” nas Definições).

## Desktop (Tauri 2, Linux)

A app desktop usa o mesmo web export + comandos Rust (`apps/desktop/README.md`).
No PC: `npm run desktop:build` gera AppImage em
`apps/desktop/src-tauri/target/release/bundle/appimage/`. No CI,
`.github/workflows/desktop-build.yml` publica `desktop-latest`
(`Ulises-Linux.AppImage` + versão `Ulises-<versão>-x86_64.AppImage`). Requer `poppler` instalado no sistema para o
viewer de PDF local/Cloud. As origens Tauri (`tauri://localhost`,
`http://tauri.localhost`, `https://tauri.localhost`) têm de estar em
`CORS_ORIGINS` e no CORS do R2.

### Uploads em WebViews nativas

APK Android e app desktop Tauri enviam ficheiros via proxy autenticado da API
(`PUT /files/upload/:uploadId/content` e `/parts/:partNumber`), porque o CORS
do R2 só está efetivo para `https://ulises.cleiva.dev`. Preview de texto usa
`GET /files/:id/content`. No browser web o PUT direto ao R2 mantém-se.

### Atualizações desktop

O desktop consulta `GET /api/v1/desktop/latest` e instala o AppImage
diretamente na app (download via `GET /api/v1/desktop/appimage`, substituição
atómica do `$APPIMAGE` e restart), sem browser nem login GitHub. No Android o
banner de update descarrega o APK dentro da app e abre o instalador do sistema
(pedindo permissão de “instalar apps desconhecidas” se necessário). A fila
offline do Android é entregue ao WorkManager nativo quando a app vai para
segundo plano.

## Troubleshooting

| Sintoma | Causa provável / solução |
| --- | --- |
| `502` em `https://ulises.cleiva.dev` | Tunnel Public Hostname com `https://localhost:8080`; mudar para `http://localhost:8080` |
| `404` no site mas API OK | Caddy com bind mount preso a `apps/web/out` apagado; montar `apps/web` (já corrigido) e recrear Caddy: `docker compose -f docker-compose.prod.yml up -d --force-recreate caddy` |
| Uploads falham no browser/app | CORS do bucket R2 sem a origem (`https://ulises.cleiva.dev` ou `https://localhost`/`capacitor://localhost`) |
| Login falha / erros 401 | Confirmar `JWT_SECRET` consistente entre api e worker (vem do `.env` raiz) e relógio do sistema |
| Contentores não voltam após reboot | `systemctl status docker`; `~/scripts/ulises-start.sh`; logs com `~/scripts/ulises-logs.sh` |
| Thumbnails de PDF falham | `pdftoppm` em falta na imagem (Dockerfile instala `poppler-utils`) |
