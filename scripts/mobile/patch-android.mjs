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

// androidx.documentfile (DocumentFile/SAF) para o plugin LocalFiles
if (!gradle.includes("androidx.documentfile:documentfile")) {
  const depAnchor = "implementation project(':capacitor-android')";
  if (!gradle.includes(depAnchor)) {
    console.warn("patch-android: âncora de dependencies não encontrada; documentfile não adicionado");
  } else {
    gradle = gradle.replace(
      depAnchor,
      `${depAnchor}\n    implementation "androidx.documentfile:documentfile:1.0.1"`,
    );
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

console.log(
  `patch-android: aplicado (versão ${version}, versionCode ${code}) + plugin LocalFiles`,
);
