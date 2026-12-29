/**
 * Link estável para o APK Android mais recente (release rolling `android-latest`
 * publicada pelo workflow `.github/workflows/mobile-build.yml`).
 * Pode ser sobrescrito em build com NEXT_PUBLIC_ANDROID_APK_URL.
 */
export const ANDROID_APK_URL =
  process.env.NEXT_PUBLIC_ANDROID_APK_URL ||
  "https://github.com/cleivaj/ulises/releases/download/android-latest/Ulises.apk";

export const ANDROID_RELEASES_URL = "https://github.com/cleivaj/ulises/releases";
