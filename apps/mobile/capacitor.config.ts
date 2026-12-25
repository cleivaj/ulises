import type { CapacitorConfig } from "@capacitor/cli";

/**
 * Ulises mobile: não há UI duplicada. O Capacitor empacota o export estático
 * do Next.js (`apps/web/out`) dentro do WebView nativo.
 *
 * Projeto nativo (uma vez, com Android Studio / Xcode instalados):
 *   npm run add:android -w @ulises/mobile
 *   npm run add:ios -w @ulises/mobile
 * Depois de mudar o frontend:
 *   npm run mobile:sync
 */
const config: CapacitorConfig = {
  appId: "com.ulises.app",
  appName: "Ulises",
  webDir: "../web/out",
  server: {
    androidScheme: "https",
  },
};

export default config;
