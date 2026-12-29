#!/usr/bin/env bash
# Compila a APK Android (debug) do Ulises.
# Pré-requisitos: Android Studio/SDK + JDK 21 (JAVA_HOME), projeto android gerado
# uma vez com: npm run add:android -w @ulises/mobile
#
# Uso: bash scripts/mobile/build-apk.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"

if [ ! -d "$ROOT/apps/mobile/android" ]; then
  echo "Projeto Android em falta. Corre primeiro:" >&2
  echo "  npm run add:android -w @ulises/mobile" >&2
  exit 1
fi

ANDROID_HOME="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$HOME/Android/Sdk}}"
if [ ! -d "$ANDROID_HOME" ]; then
  echo "Android SDK não encontrado em $ANDROID_HOME." >&2
  echo "Instala o Android Studio (Arch: sudo pacman -S android-studio) e abre-o uma vez para instalar o SDK." >&2
  exit 1
fi
export ANDROID_HOME
export ANDROID_SDK_ROOT="$ANDROID_HOME"

if [ -z "${JAVA_HOME:-}" ]; then
  # O Android Studio traz um JBR compatível (JDK 21). Usa-o se existir.
  for candidate in \
    "/opt/android-studio/jbr" \
    "$HOME/android-studio/jbr" \
    "/usr/lib/jvm/java-21-openjdk"; do
    if [ -x "$candidate/bin/java" ]; then
      export JAVA_HOME="$candidate"
      break
    fi
  done
fi

echo "==> 1/2 Sincronizar web + Capacitor"
bash scripts/mobile/sync.sh

echo "==> 2/2 Gradle assembleDebug"
cd "$ROOT/apps/mobile/android"
./gradlew assembleDebug

APK="$ROOT/apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk"
echo
echo "✅ APK: $APK"
echo "Instalar no telemóvel (depuração USB activa): adb install -r \"$APK\""
