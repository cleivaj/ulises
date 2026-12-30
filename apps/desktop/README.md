# Ulises Desktop (Tauri 2)

App desktop nativa que embrulha **o mesmo export estático do web** (`apps/web/out`)
com comandos Rust para integração nativa com o sistema de ficheiros — sem UI
duplicada. Corre em Linux via **AppImage** (o formato de distribuição oficial no desktop; usa o teu launcher/AppImageLauncher), e o código Rust é multi-plataforma.
Estado: **v0.8.0**.

## O que faz

- **Cloud completa** (login, explorador, uploads/downloads, previews, PDF
  in-app, partilhas, versões, lixeira, copiar/mover, pesquisa, perfil, tema
  claro/escuro).
- **Local files nativo** via comandos Tauri (`invoke`):
  - raízes **Home** e **Computer** (sem pedir permissões SAF);
  - listar/criar/renomear/apagar/copiar/mover/pesquisar (nome exacto case-insensitive);
  - ZIP criar/extrair;
  - abrir ficheiros com a app predefinida do sistema;
  - uploads/downloads **em streaming** para/do R2 (parts multipart via reqwest),
    `Save to device` / `Save folder to device`, cache offline/pin e
    `Share to apps` → abre o ficheiro no sistema;
  - **PDF in-app** para Cloud, Local e Offline usando `pdftoppm`/`pdfinfo`
    (poppler-utils) — instalar no Arch: `sudo pacman -S poppler`.
- **Não usa service worker** nem o plugin Capacitor; deteta Tauri via
  `window.__TAURI_INTERNALS__` (`apps/web/src/lib/platform.ts`) e o adaptador
  `apps/web/src/lib/localFiles.ts` escolhe Capacitor (Android) ou Tauri (desktop).
- Downloads de blobs (ex.: ZIP de pastas) são gravados em `~/Downloads` pelo
  comando `save_blob_to_downloads`; links externos abrem no browser do sistema.

## Auto-update via Express

A app desktop verifica `GET /api/v1/desktop/latest` ao arrancar, ao ganhar foco
e a cada 30 min (`DesktopUpdatePrompt`). Se houver versão mais recente, mostra
um banner com progresso e **Install update**: o comando Rust
`install_desktop_update` descarrega o AppImage via Express
(`/api/v1/desktop/appimage`), valida que é um ELF/AppImage, substitui
atomicamente o ficheiro apontado por `$APPIMAGE` (mantendo o caminho/launcher)
e reinicia a app (`restart_desktop_app`) — sem browser nem GitHub login. O
`app_version` vem do comando Rust `app_version` (`CARGO_PKG_VERSION`).

## Compilar localmente (Linux)

Pré-requisitos (Arch): `rust`, `webkit2gtk-4.1`, `gtk3`, `libsoup3`, `librsvg`,
`poppler` (runtime PDF), Node 24.
No Ubuntu (CI): `libwebkit2gtk-4.1-dev libsoup-3.0-dev libgtk-3-dev libayatana-appindicator3-dev librsvg2-dev patchelf poppler-utils`.

```bash
npm install
npm run desktop:sync     # build web com NEXT_PUBLIC_API_URL do .env (FRONT_URL)
npm run desktop:build    # build web + npx tauri build (AppImage)
# ou passo a passo:
bash scripts/desktop/sync.sh
cd apps/desktop && npx tauri build --bundles appimage
```

Saída: `apps/desktop/src-tauri/target/release/bundle/appimage/Ulises_<version>_amd64.AppImage`
(também `src-tauri/target/release/ulises-desktop` para correr diretamente).

Para testar a UI em dev: `npm run dev:web` (porta 3000) e noutro terminal
`npm run dev -w @ulises/desktop` (Tauri `devUrl` = `http://localhost:3000`).

## CI

`.github/workflows/desktop-build.yml` corre em `ubuntu-24.04`, instala deps do
Tauri + poppler-utils, faz `scripts/desktop/sync.sh` + `npx tauri build`,
publica o artifact `ulises-desktop-linux` e a release rolling `desktop-latest`
(`Ulises-Linux.AppImage` fixo, `Ulises-<versão>-x86_64.AppImage` versionado e `latest.json`).

## CORS

O WebView do Tauri usa origem própria (`tauri://localhost` no Linux/macOS,
`http://tauri.localhost`/`https://tauri.localhost` no Windows) — incluída em
`CORS_ORIGINS` da API, no `.env.prod.example` e no CORS do bucket R2.
