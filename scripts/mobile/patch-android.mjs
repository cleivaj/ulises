// Personaliza o projeto Android gerado pelo Capacitor:
//  - versionName/versionCode a partir de apps/mobile/package.json (ou env
//    APP_VERSION_NAME / APP_VERSION_CODE vindos do CI);
//  - signingConfig de release quando existirem os secrets/ENV ANDROID_KEYSTORE_*.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readAndroidVersion } from "./android-version.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const gradlePath = resolve(ROOT, "apps/mobile/android/app/build.gradle");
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
  writeFileSync(gradlePath, gradle);
  console.log(`patch-android: versão ${version} (${code}) já aplicada; defaults atualizados`);
  process.exit(0);
}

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

writeFileSync(gradlePath, gradle);
console.log(`patch-android: aplicado (versão ${version}, versionCode ${code})`);
