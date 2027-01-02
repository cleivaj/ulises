/** Base pública do web (definida no build com NEXT_PUBLIC_FRONT_URL). */
export const FRONT_URL = (process.env.NEXT_PUBLIC_FRONT_URL ?? "").replace(/\/+$/, "");

/**
 * Link estável para a APK Android mais recente: servida pelo próprio Express
 * (`GET /api/v1/mobile/apk`), que faz proxy/cache da release GitHub — evita
 * login/redirect do GitHub no telemóvel. Pode ser sobrescrito em build com
 * NEXT_PUBLIC_ANDROID_APK_URL.
 */
export const ANDROID_APK_URL =
  process.env.NEXT_PUBLIC_ANDROID_APK_URL ||
  (FRONT_URL ? `${FRONT_URL}/api/v1/mobile/apk` : "/api/v1/mobile/apk");

/**
 * Link estável para o AppImage Linux mais recente: servido pelo Express
 * (`GET /api/v1/desktop/appimage`), proxy da release `desktop-latest`.
 */
export const DESKTOP_APPIMAGE_URL =
  process.env.NEXT_PUBLIC_DESKTOP_APPIMAGE_URL ||
  (FRONT_URL ? `${FRONT_URL}/api/v1/desktop/appimage` : "/api/v1/desktop/appimage");

export const ANDROID_RELEASES_URL = "https://github.com/cleivaj/ulises/releases";

/**
 * Link público (partilhas/convites): usa sempre o URL devolvido pela API
 * (construído com FRONT_URL no servidor); nunca usar window.location.origin
 * dentro da app Capacitor, onde o origin é https://localhost ou
 * capacitor://localhost.
 */
export function publicAppLink(serverUrl: string | null | undefined, pathWithQuery: string): string {
  if (serverUrl) return serverUrl;
  if (FRONT_URL) return `${FRONT_URL}${pathWithQuery}`;
  if (typeof window !== "undefined") {
    const { protocol, hostname, origin } = window.location;
    if (
      protocol !== "capacitor:" &&
      hostname !== "localhost" &&
      hostname !== "127.0.0.1"
    ) {
      return `${origin}${pathWithQuery}`;
    }
  }
  return pathWithQuery;
}
