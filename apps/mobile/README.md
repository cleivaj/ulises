# Ulises Mobile (Capacitor)

App Android/iOS que embrulha o export estático do Next (`apps/web/out`) — a UI é
a **mesma** do site, sem duplicação. Estado atual: **v0.1.1 Cloud-only** (login,
explorador, upload, previews, versões, partilhas, lixeira) com safe areas Android
e verificação automática de atualizações (APK sideload, sem Play Store).

## Build no GitHub Actions (recomendado — sem Android Studio)

`.github/workflows/mobile-build.yml` compila a APK no runner (Node 24, Java 21,
Android SDK 37), gerando `apps/mobile/android` e correndo `scripts/mobile/sync.sh`
com `FRONT_URL` (repo variable `ULISES_FRONT_URL`, default
`https://ulises.cleiva.dev`). Acciona em Actions → "Mobile build (Android APK)" →
Run workflow, ou push para `main`/`master`; tags `v*` ou `publish_release` criam
GitHub Release. A APK fica no artifact `ulises-android` (`dist/Ulises.apk`,
`dist/Ulises-<versão>[-debug].apk`, `dist/latest.json`) e a release rolling
`android-latest` é atualizada em cada push para `main`.

### Versão e atualização automática

- `npm run version:bump -- patch|minor|major|x.y.z` sincroniza a versão em todos
  os `package.json` + `package-lock.json`.
- `scripts/mobile/android-version.mjs` converte a versão em
  `versionName`/`versionCode` (`0.1.1` → `1001`); `scripts/mobile/patch-android.mjs`
  (chamado pelo `sync.sh`) aplica ao projeto gerado.
- `GET /api/v1/mobile/latest` (API) devolve `{ version, build, apkUrl, notes,
  publishedAt }` a partir da release `android-latest` + `latest.json`.
- `apps/web/src/components/MobileUpdatePrompt.tsx` compara `App.getInfo().build`
  com `latest.build` ao arrancar, ao voltar do background e a cada 30 min; mostra
  um banner com "Download update" que abre o APK no browser para instalar.

### Assinatura estável (updates sem desinstalar)

Para o Android aceitar a nova APK por cima da anterior é preciso a mesma chave.
```bash
bash scripts/mobile/create-keystore.sh
```
Adiciona no GitHub (Settings → Secrets and variables → Actions):
`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`,
`ANDROID_KEY_PASSWORD`. Com os 4 secrets o CI faz `assembleRelease` assinado;
sem eles faz `assembleDebug`. Guarda a keystore + passwords em backup (fora do
repo) — sem eles não consegues atualizar instalações existentes.

A build local é opcional: precisa de JDK 21 + Android SDK (Android Studio ou
command-line tools); `scripts/mobile/build-apk.sh` deteta `~/Android/Sdk` e
`~/android-studio/jbr`. O Java 27 do sistema não é recomendado para Gradle/AGP.
iOS (opcional): macOS + Xcode 16+.

## Configuração

`capacitor.config.ts`:
- `appId: com.ulises.app`, `appName: Ulises`
- `webDir: ../web/out`
- `server.androidScheme: "https"` → a WebView Android corre em `https://localhost`
- `plugins.SystemBars.insetsHandling: "css"` → injeta `--safe-area-inset-*`; o CSS usa
  `--safe-top/--safe-bottom` para o header não ficar por baixo da status bar

Origens CORS necessárias (já incluídas no `.env.prod.example` e no bucket R2):
- API `CORS_ORIGINS`: `https://ulises.cleiva.dev,https://localhost,capacitor://localhost,http://localhost`
- R2 CORS: `https://ulises.cleiva.dev`, `https://localhost` (Android), `capacitor://localhost` (iOS)

Plugins Capacitor usados pelo web (`apps/web` + `apps/mobile`):
- `@capacitor/browser` — abrir downloads/PDF no browser do sistema (Custom Tabs)
- `@capacitor/filesystem` + `@capacitor/share` — guardar ZIP/blob na cache da app e abrir a share sheet nativa
- `@capacitor/app` — `getInfo()` (versão/build instalados) e `appStateChange` para reconsultar updates
- `@capacitor/core` (`SystemBars`) — safe areas edge-to-edge Android e estilo dos ícones da status bar

## Gerar o projeto nativo (uma vez)

```bash
# na raiz do repositório
npm install
npm run add:android -w @ulises/mobile   # cria apps/mobile/android (gitignored)
npm run add:ios -w @ulises/mobile       # macOS apenas
```

## Sincronizar o web com o domínio de produção

```bash
npm run mobile:sync                                      # lê FRONT_URL do .env
FRONT_URL=https://ulises.cleiva.dev bash scripts/mobile/sync.sh   # CI / sem .env
```

`scripts/mobile/sync.sh` compila o shared + web com
`NEXT_PUBLIC_API_URL=https://<domínio>/api/v1`, cria `android/` se não existir
(`cap add android`), corre `npx cap sync android` e aplica
`node scripts/mobile/patch-android.mjs` (versão + signingConfig release).

## Compilar a APK

```bash
bash scripts/mobile/build-apk.sh
# APK debug: apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk
adb install -r apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk
```

O script deteta `~/Android/Sdk` e `~/android-studio/jbr` (ou `JAVA_HOME`).
Para distribuição/atualizações estáveis usar a keystore de release descrita acima
(`scripts/mobile/create-keystore.sh` + secrets no GitHub Actions).

## Comportamento na WebView

- `apps/web/src/lib/platform.ts` deteta `Capacitor.isNativePlatform()`.
- Downloads de ficheiros (URLs pré-assinados com `Content-Disposition: attachment`)
  abrem no browser do sistema via `@capacitor/browser`.
- Previews de PDF: a WebView Android não tem leitor de PDF embutido; o modal
  mostra "Open PDF in browser" / Download em vez de `<iframe>`.
- Downloads de ZIP/blob (pastas e links de partilha) são gravados em
  `Directory.Cache` e abertos na share sheet nativa (Guardar em Ficheiros, etc.).
- Uploads usam o `<input type="file">` da WebView (picker nativo) e vão direto
  para o R2 (precisa CORS com `https://localhost` / `capacitor://localhost`).

## Próximo marco (v0.2 — Híbrida, planeado)

- Tabs **Cloud** | **Local** e painel de transferências.
- Área Local: navegação de ficheiros do dispositivo via Storage Access Framework
  (Android) / UIDocumentPicker (iOS), com um pequeno plugin nativo Capacitor.
- Transferências Local → Cloud e Cloud → Local com progresso/pausa/retry.
- Depois: cache offline/pin, backup automático de pastas e uploads em background.
