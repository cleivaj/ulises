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
  plugins: {
    // Plugin core do Capacitor 9: injeta as safe areas em --safe-area-inset-*.
    // O CSS do web usa --safe-top/--safe-bottom (globals.css) para o header
    // não ficar por baixo da barra de estado no Android edge-to-edge.
    SystemBars: {
      insetsHandling: "css",
      initialViewportFitValueHint: "cover",
      // "DEFAULT" segue o tema do sistema no arranque (igual ao tema inicial
      // da web); o JS sincroniza depois com o tema escolhido na app.
      style: "DEFAULT",
    },
  },
};

export default config;
