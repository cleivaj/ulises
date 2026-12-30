// Personaliza o projeto Android gerado pelo Capacitor:
//  - versionName/versionCode a partir de apps/mobile/package.json (ou env
//    APP_VERSION_NAME / APP_VERSION_CODE vindos do CI);
//  - signingConfig de release quando existirem os secrets/ENV ANDROID_KEYSTORE_*;
//  - plugin nativo LocalFiles (SAF): copia o Java e regista-o no MainActivity;
//  - dependência androidx.documentfile para o DocumentFile.
import {
  readFileSync,
  writeFileSync,
  existsSync,
  mkdirSync,
  copyFileSync,
} from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readAndroidVersion } from "./android-version.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const ANDROID_DIR = resolve(ROOT, "apps/mobile/android");
const gradlePath = resolve(ANDROID_DIR, "app/build.gradle");
const MARKER = "// ULISES_ANDROID_PATCH";

if (!existsSync(gradlePath)) {
  console.error(`build.gradle não encontrado: ${gradlePath}`);
  process.exit(1);
}

const { version, code } = readAndroidVersion();
let gradle = readFileSync(gradlePath, "utf8");

if (gradle.includes(MARKER)) {
  // Já patchado (sync repetido): atualiza apenas os defaults de versão.
  gradle = gradle.replace(
    /def appVersionName = System\.getenv\("APP_VERSION_NAME"\) \?: "[^"]*"/,
    `def appVersionName = System.getenv("APP_VERSION_NAME") ?: "${version}"`,
  );
  gradle = gradle.replace(
    /def appVersionCode = \(System\.getenv\("APP_VERSION_CODE"\) \?: "\d+"\)\.toInteger\(\)/,
    `def appVersionCode = (System.getenv("APP_VERSION_CODE") ?: "${code}").toInteger()`,
  );
} else {
  const header = `${MARKER}
// Versão derivada de apps/mobile/package.json (versionName/build do APK).
// Em CI pode ser sobreposta via APP_VERSION_NAME / APP_VERSION_CODE.
def appVersionName = System.getenv("APP_VERSION_NAME") ?: "${version}"
def appVersionCode = (System.getenv("APP_VERSION_CODE") ?: "${code}").toInteger()

// Release assinado só quando o CI injeta keystore + passwords (GitHub Secrets):
// ANDROID_KEYSTORE_PATH (ficheiro), ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_ALIAS, ANDROID_KEY_PASSWORD.
def hasReleaseSigning = [
    "ANDROID_KEYSTORE_PATH",
    "ANDROID_KEYSTORE_PASSWORD",
    "ANDROID_KEY_ALIAS",
    "ANDROID_KEY_PASSWORD",
].every { System.getenv(it) }

`;

  gradle = header + gradle;

  // versionCode / versionName do bloco defaultConfig
  gradle = gradle.replace(/versionCode\s+\d+/, "versionCode appVersionCode");
  gradle = gradle.replace(/versionName\s+"[^"]*"/, "versionName appVersionName");

  // Sem minify (webview + reflexão do Capacitor) para build release mais previsível
  gradle = gradle.replace(/minifyEnabled\s+true/g, "minifyEnabled false");

  // signingConfigs antes de buildTypes
  gradle = gradle.replace(
    /(\n\s*)buildTypes\s*\{/,
    `$1signingConfigs {
        if (hasReleaseSigning) {
            release {
                storeFile file(System.getenv("ANDROID_KEYSTORE_PATH"))
                storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")
                keyAlias System.getenv("ANDROID_KEY_ALIAS")
                keyPassword System.getenv("ANDROID_KEY_PASSWORD")
            }
        }
    }
$1buildTypes {`,
  );

  // associa signingConfig.release ao buildType release quando disponível
  gradle = gradle.replace(
    /(buildTypes\s*\{\s*release\s*\{)/,
    `$1
            if (hasReleaseSigning) {
                signingConfig signingConfigs.release
            }`,
  );
}

// Limpeza: versões anteriores adicionavam DocumentFile (SAF); agora o plugin
// usa java.io.File + MANAGE_EXTERNAL_STORAGE.
gradle = gradle.replace(/\n\s*implementation "androidx\.documentfile:documentfile:[^"]*"/g, "");

// WorkManager para a fila offline de uploads/downloads em background nativo.
if (!gradle.includes("androidx.work:work-runtime")) {
  const depAnchor = "implementation project(':capacitor-android')";
  if (gradle.includes(depAnchor)) {
    gradle = gradle.replace(
      depAnchor,
      `${depAnchor}\n    implementation "androidx.work:work-runtime:2.10.0"`,
    );
  } else {
    console.warn("patch-android: âncora de dependencies não encontrada; WorkManager não adicionado");
  }
}
writeFileSync(gradlePath, gradle);

// Plugin nativo LocalFiles (SAF) — copiado para o projeto gerado.
const pluginTemplate = resolve(ROOT, "apps/mobile/native/android/LocalFilesPlugin.java");
if (!existsSync(pluginTemplate)) {
  console.error(`Template do plugin LocalFiles não encontrado: ${pluginTemplate}`);
  process.exit(1);
}
const javaDir = resolve(ANDROID_DIR, "app/src/main/java/com/ulises/app");
mkdirSync(javaDir, { recursive: true });
copyFileSync(pluginTemplate, resolve(javaDir, "LocalFilesPlugin.java"));
const workerTemplate = resolve(ROOT, "apps/mobile/native/android/BackgroundTransferWorker.java");
if (existsSync(workerTemplate)) {
  copyFileSync(workerTemplate, resolve(javaDir, "BackgroundTransferWorker.java"));
} else {
  console.warn("patch-android: BackgroundTransferWorker.java não encontrado");
}

// Regista o plugin no MainActivity (antes do super.onCreate, como o BridgeActivity exige).
const mainActivityPath = resolve(javaDir, "MainActivity.java");
if (existsSync(mainActivityPath)) {
  let mainActivity = readFileSync(mainActivityPath, "utf8");
  if (!mainActivity.includes("LocalFilesPlugin.class")) {
    const anchor = "super.onCreate(savedInstanceState);";
    if (!mainActivity.includes(anchor)) {
      console.warn("patch-android: super.onCreate não encontrado no MainActivity");
    } else {
      mainActivity = mainActivity.replace(
        anchor,
        `registerPlugin(LocalFilesPlugin.class);\n        ${anchor}`,
      );
      writeFileSync(mainActivityPath, mainActivity);
    }
  }
} else {
  console.warn(`patch-android: MainActivity não encontrado em ${mainActivityPath}`);
}

// Manifest: permissão All files access + intent filters para abrir pastas/ficheiros.
const manifestPath = resolve(ANDROID_DIR, "app/src/main/AndroidManifest.xml");
if (existsSync(manifestPath)) {
  let manifest = readFileSync(manifestPath, "utf8");
  if (!manifest.includes("xmlns:tools=")) {
    manifest = manifest.replace(
      '<manifest xmlns:android="http://schemas.android.com/apk/res/android"',
      '<manifest xmlns:android="http://schemas.android.com/apk/res/android"\n    xmlns:tools="http://schemas.android.com/tools"',
    );
  }
  if (!manifest.includes("requestLegacyExternalStorage")) {
    manifest = manifest.replace(
      "<application",
      '<application\n        android:requestLegacyExternalStorage="true"',
    );
  }
  if (!manifest.includes("MANAGE_EXTERNAL_STORAGE")) {
    manifest = manifest.replace(
      "</manifest>",
      `    <!-- ULISES_ALL_FILES_ACCESS -->
    <uses-permission android:name="android.permission.MANAGE_EXTERNAL_STORAGE" tools:ignore="ScopedStorage" />
    <uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />
    <uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" android:maxSdkVersion="29" />
</manifest>`,
    );
  }
  if (!manifest.includes("REQUEST_INSTALL_PACKAGES")) {
    manifest = manifest.replace(
      "</manifest>",
      `    <!-- ULISES_APK_INSTALL -->
    <uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />
</manifest>`,
    );
  }
  if (!manifest.includes("ULISES_FILE_MANAGER_INTENTS")) {
    const filters = `            <!-- ULISES_FILE_MANAGER_INTENTS -->
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <data android:scheme="content" />
                <data android:scheme="file" />
                <data android:mimeType="resource/folder" />
                <data android:mimeType="inode/directory" />
                <data android:mimeType="vnd.android.document/directory" />
            </intent-filter>
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <data android:scheme="content" />
                <data android:scheme="file" />
                <data android:mimeType="*/*" />
            </intent-filter>
        </activity>`;
    manifest = manifest.replace("        </activity>", filters);
  }
  writeFileSync(manifestPath, manifest);
} else {
  console.warn(`patch-android: AndroidManifest.xml não encontrado em ${manifestPath}`);
}

// FileProvider: expor ficheiros de qualquer volume (interno/SD) para "Open with".
const filePathsPath = resolve(ANDROID_DIR, "app/src/main/res/xml/file_paths.xml");
if (existsSync(filePathsPath)) {
  let filePaths = readFileSync(filePathsPath, "utf8");
  if (!filePaths.includes("<root-path")) {
    filePaths = filePaths.replace(
      "</paths>",
      '    <root-path name="ulises_root" path="." />\n</paths>',
    );
  }
  if (!filePaths.includes("<files-path")) {
    filePaths = filePaths.replace(
      "</paths>",
      '    <files-path name="ulises_files" path="." />\n</paths>',
    );
  }
  writeFileSync(filePathsPath, filePaths);
}

console.log(
  `patch-android: aplicado (versão ${version}, versionCode ${code}) + plugin LocalFiles (All files access)`,
);
