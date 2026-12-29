# Ulises Mobile (Capacitor)

App Android/iOS que embrulha o export estático do Next (`apps/web/out`) — a UI é
a **mesma** do site, sem duplicação. Estado atual: **v0.1 Cloud-only** (login,
explorador, upload, previews, versões, partilhas, lixeira).

## Pré-requisitos

- Android: Android Studio (SDK + JBR 21). Em Arch Linux: descarregar o tar.gz de
  https://developer.android.com/studio e extrair para `~/android-studio`; abrir
  uma vez para instalar o SDK em `~/Android/Sdk`. (O Java 27 do sistema não é
  recomendado para o Gradle/AGP.)
- iOS (opcional): macOS + Xcode 16+.

## Configuração

`capacitor.config.ts`:
- `appId: com.ulises.app`, `appName: Ulises`
- `webDir: ../web/out`
- `server.androidScheme: "https"` → a WebView Android corre em `https://localhost`

Origens CORS necessárias (já incluídas no `.env.prod.example` e no bucket R2):
- API `CORS_ORIGINS`: `https://ulises.cleiva.dev,https://localhost,capacitor://localhost,http://localhost`
- R2 CORS: `https://ulises.cleiva.dev`, `https://localhost` (Android), `capacitor://localhost` (iOS)

Plugins Capacitor usados pelo web (`apps/web` + `apps/mobile`):
- `@capacitor/browser` — abrir downloads/PDF no browser do sistema (Custom Tabs)
- `@capacitor/filesystem` + `@capacitor/share` — guardar ZIP/blob na cache da app e abrir a share sheet nativa
- `@capacitor/core`

## Gerar o projeto nativo (uma vez)

```bash
# na raiz do repositório
npm install
npm run add:android -w @ulises/mobile   # cria apps/mobile/android (gitignored)
npm run add:ios -w @ulises/mobile       # macOS apenas
```

## Sincronizar o web com o domínio de produção

```bash
npm run mobile:sync
```

`scripts/mobile/sync.sh` lê `FRONT_URL` do `.env` da raiz, recompila o web com
`NEXT_PUBLIC_API_URL=https://<domínio>/api/v1`, e corre `npx cap sync`.

## Compilar a APK

```bash
bash scripts/mobile/build-apk.sh
# APK debug: apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk
adb install -r apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk
```

O script deteta `~/Android/Sdk` e `~/android-studio/jbr` (ou `JAVA_HOME`).
Para distribuição fora de debug seria preciso criar uma keystore e assinar uma
release (`assembleRelease`), ou usar o Android Studio → Build → Generate Signed APK.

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
