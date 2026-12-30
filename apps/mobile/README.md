# Ulises Mobile (Capacitor)

App Android/iOS que embrulha o export estático do Next (`apps/web/out`) — a UI é
a **mesma** do site, sem duplicação. Estado atual: **v0.8.0 Híbrida + offline + PDF in-app + share sheet + perfil/tema + APK self-hosted + background nativo**
— login, explorador Cloud, previews, versões, partilhas, lixeira, gestor de
ficheiros locais com **All files access** (armazenamento interno + SD card),
transferências Local ↔ Cloud (ficheiros e pastas recursivas), copiar/mover/criar/
extrair ZIP, share sheet, pesquisa local, favoritos/recentes, cache offline/pin
de ficheiros e pastas, fila offline de uploads/downloads, intent filters `*/*`
para abrir ficheiros/pastas com o Ulises, safe areas Android e atualizações
automáticas (APK sideload, sem Play Store).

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

## Marco v0.2 — Híbrida (Cloud + Local)

- Sidebar com **My files** (Cloud) e **Local files** (só Android; na web mostra
  aviso para instalar a APK).
- **Local files** funciona como gestor de ficheiros do telemóvel usando a
  permissão **All files access** (`MANAGE_EXTERNAL_STORAGE`, Android 11+):
  - Sem pedir "conectar pasta" / SAF. Ao abrir a primeira vez, botão **Grant all
    files access** abre as Definições do Android; ao ativar “Allow access to
    manage all files” para o Ulises, a app deteta automaticamente e mostra
    **Internal storage** + cartões SD.
  - Navegar pastas, criar pasta, renomear, apagar (recursivo); não há permissão
    ampla implícita — o Android mostra o toggle especial e o utilizador pode
    revogar em qualquer altura.
  - Selecionar ficheiros com checkboxes / "Select all files" → **Upload to Cloud** →
    escolher pasta de destino no Cloud (FolderPicker) → upload em streaming
    (single PUT ou multipart, com o mesmo painel de transferências/pausa/retry).
  - No Cloud, cada ficheiro tem **Save to device** → escolher pasta local →
    download em streaming para o armazenamento (nome único se já existir).
- `LocalFilesPlugin` (Java, `apps/mobile/native/android/LocalFilesPlugin.java`)
  injetado no projeto gerado pelo `scripts/mobile/patch-android.mjs`:
  `java.io.File` + `FileInputStream`/`FileOutputStream`, sem DocumentFile/SAF.
  Uploads e downloads usam `HttpURLConnection` em streaming, sem carregar o
  ficheiro inteiro em memória.
- `patch-android.mjs` também adiciona ao manifest:
  - `MANAGE_EXTERNAL_STORAGE` (+ `READ/WRITE_EXTERNAL_STORAGE` antigos até API 32/29
    e `requestLegacyExternalStorage` para Android 10);
  - intent filters `ACTION_VIEW` para pastas (`resource/folder`, `inode/directory`,
    `vnd.android.document/directory`, `application/x-directory`) e para todos os
    ficheiros (`*/*`, scheme `file`/`content`), para o Ulises aparecer como opção
    em “Abrir com” e poder ser escolhido como app de ficheiros predefinida onde o
    Android/OEM permitir.
  - tocar num ficheiro local abre-o noutra app (`openFile` via FileProvider +
    chooser “Open with”, excluindo o próprio Ulises para evitar loop); o checkbox
    continua a servir para selecionar/upload. O `file_paths.xml` passa a incluir
    `<root-path>` para cobrir armazenamento interno e SD.
  - `apps/web` lê `App.getLaunchUrl()` / `appUrlOpen` e abre a pasta/ficheiro
    recebido no explorador Local (mapeia `file://` e
    `ExternalStorageProvider` `content://` para caminho local).
- **Limitação do Android:** não existe API pública para uma app de terceiros se
  tornar o gestor de ficheiros padrão universal nem substituir o seletor do
  sistema (DocumentsUI). O caminho prático é ativar All files access e escolher
  Ulises em “Abrir com” (ou nas Definições do OEM que tenham “App de ficheiros
  predefinida”).

## Marco v0.3 — Gestor de ficheiros completo

- **Upload recursivo Local → Cloud:** seleciona ficheiros e/ou pastas; a árvore
  local é percorrida, as pastas são criadas/reutilizadas na Cloud (preservando a
  estrutura) e os ficheiros entram no pipeline de upload em streaming existente
  (single/multipart, painel de transferências).
- **Download recursivo Cloud → Local:** ação **Save folder to device** em pastas
  Cloud; cria a árvore local e descarrega cada ficheiro em streaming para a pasta
  escolhida (nomes únicos em conflito).
- **Operações locais:** copiar/mover (entre pastas/volumes, com fallback
  copy+delete), criar pasta, renomear, apagar, abrir noutra app (**Open with**),
  **Share** (ACTION_SEND/SEND_MULTIPLE) e **ZIP** (criar ZIP de seleção e
  extrair ZIP com proteção contra zip-slip).
- **Pesquisa local recursiva** na pasta atual por **nome exacto** (case-insensitive, debounce 350ms, até 200 resultados; resultados ligados à query atual).
- **Favoritos e recentes** de pastas (localStorage).
- **Cloud:** copiar ficheiro/pasta server-side (`POST /files/:id/copy`, partilha
  os blobs sem duplicar storage nem versões; nome auto-sufixado em conflito) e
  mover já existente.
- **Intent filters** `*/*` + pastas para o Android oferecer o Ulises em “Abrir
  com”; abrir uma pasta/ficheiro externo mostra-o no explorador Local.

## Marco v0.4 — Offline cache/pin + filas offline

- **Pin offline (Cloud → armazenamento privado da app):** botão de pin em cada
  ficheiro/pasta Cloud (`pinCloudEntry`/`pinCloudFile`/`pinCloudFolder`) e ecrã
  **Offline** (sidebar) para navegar, abrir com outras apps, partilhar e remover
  cópias offline. Ficheiros ficam em `filesDir/offline/files/<cloudId>/<nome>`
  via `saveDownloadToOffline` (streaming, sem All files access); open/share usam
  FileProvider (`<files-path>` no `file_paths.xml`). O menu Offline mostra
  também a fila pendente e o estado online/offline.
- **Fila offline de uploads:** ficheiros/pastas selected em Local files quando
  offline (ou falha de rede) ficam em `localStorage` (`QueuedUploadJob`) e são
  reenviados automaticamente quando a ligação volta (`online` event, foco da app
  e retry a cada 30 s); aparecem no painel Transfers e no ecrã Offline.
- **Fila offline de downloads:** “Save to device”/“Save folder to device” sem
  rede fica em fila (`QueuedDownloadJob`) e corre quando online.
- **Pins e filas persistem** entre arranques da app; o estado atualiza via
  evento interno + evento `storage`.

## Marco v0.5 — Visualizador de PDF in-app

- No Android, o modal de preview de PDF deixa de mandar para o browser: o
  plugin `LocalFiles` descarrega o PDF para a cache da app (`openPdfPreview`,
  uma vez por versão) e renderiza cada página com `android.graphics.pdf.PdfRenderer`
  (`renderPdfPage`) para JPEG base64.
- Componente `NativePdfPreview` mostra a página no modal com navegação
  anterior/próxima, contador `Page X / Y`, zoom 75%–300%, retry e “Open in
  browser”; o botão Download continua disponível. PDFs protegidos por password
  mostram erro claro. Na web mantém-se o `<iframe>` nativo do browser.

## Marco v0.5.1 — Partilhar ficheiros Cloud com outras apps

- Ação **Share to apps** nos ficheiros Cloud (e botão **Share to apps** no modal
  de preview): descarrega o ficheiro para a cache temporária da app
  (`cacheDir/share/<id>-v<version>/<nome>` via `saveDownloadToCache`) e abre o
  share sheet nativo Android (Gmail, WhatsApp, Drive, etc.). Se o ficheiro já
  estiver pinned offline, partilha diretamente a cópia offline (funciona sem
  rede).
- A antiga ação de link público passou a chamar-se **Share link** (mantém o
  modal de partilha do Ulises). Ficheiros locais/offline continuam a usar o
  share sheet nativo na seleção ou na linha.
- Pastas Cloud continuam a usar **Download as ZIP**, que na app abre a share
  sheet nativa com o ZIP.

## Marco v0.6 — Perfil, tema claro/escuro e PDF local/offline

- **Perfil (sidebar → avatar/engrenagem):** alterar nome (`PATCH /auth/profile`),
  alterar palavra-passe (`POST /auth/change-password` com password atual) e
  escolher tema **Light/Dark**.
- **Tema escuro global** com transição suave (~0.4s) para não “cegar” ao trocar;
  persistido em `localStorage` e aplicado antes do primeiro paint (script no
  `<head>`), incluindo páginas de login/registo/partilha.
- **Visualizador de PDF nativo também para Local files e Offline:** tocar num
  `.pdf` local/offline abre o mesmo viewer in-app (PdfRenderer); continua a haver
  “Open with app” e “Share” no modal.

## Marco v0.6.1 — Atualizações servidas pelo próprio Express

- `GET /api/v1/mobile/apk` (público): o Express descarrega a APK da release
  GitHub, mantém cache em memória por build e serve-a com `Content-Type`
  `application/vnd.android.package-archive` e `Content-Disposition` — o
  browser/WebView do telemóvel já não é redirecionado para o GitHub nem pede
  login.
- `/api/v1/mobile/latest` devolve `apkUrl = <FRONT_URL>/api/v1/mobile/apk`;
  o botão APK do site e o banner de update usam esse URL.

## Marco v0.8 — Uploads/downloads em background nativo (WorkManager)

- Quando a app vai para segundo plano com fila offline pendente, o JS entrega
  os jobs + tokens/workspace ao plugin; o **WorkManager** (`BackgroundTransferWorker.java`,
  `androidx.work:work-runtime:2.10.0`) corre com constraint de rede mesmo com a
  app fechada e processa uploads (incl. pastas recursivas, single/multipart) e
  downloads (ficheiro/pasta) nativamente em Java.
- O Worker renova o access token via refresh token e guarda os tokens novos em
  `SharedPreferences`; ao voltar à app, `AuthProvider` sincroniza os tokens
  antes do bootstrap e o Explorer recupera jobs restantes/tokens
  (`recoverBackgroundTransfers`), voltando a processar em JS o que falhou.
- Handoff é feito em `visibilitychange`/`appStateChange`; se a app for fechada,
  o WorkManager continua. Sem foreground service/notificação obrigatória
  (WorkManager persistente com constraint `NetworkType.CONNECTED`).

## Uploads em WebView nativa

Como o CORS do bucket para origens Capacitor/Tauri não é confiável, os uploads
feitos a partir do seletor de ficheiros da WebView (Android e desktop Tauri)
passam pela API (`PUT /api/v1/files/upload/:uploadId/content` ou
`/parts/:partNumber`) em vez do PUT direto ao R2. O worker nativo de background
e o separador Local continuam a usar PUT direto (HttpURLConnection não tem
CORS). O preview de texto usa `GET /api/v1/files/:id/content`.

## Auto-update in-app (Android)

O banner de atualização já não abre o browser: `downloadApkUpdate` descarrega
o APK da API para a cache interna com progresso (`apkUpdateProgress`), e
`installDownloadedApk` abre o instalador do Android via FileProvider
(`REQUEST_INSTALL_PACKAGES`). Se o utilizador ainda não permitiu “instalar
apps desconhecidas” para o Ulises, a app abre as definições respetivas e, ao
voltar, retoma automaticamente a instalação. O APK fica em cache e é limpo
quando há um download novo.

## Próximos passos (planeado)

- Backup automático de pastas (ficou pendente por opção).
- Uploads/downloads em background nativo persistente (foreground service) e
  sincronização de pins mais recente (refresh offline copies).
