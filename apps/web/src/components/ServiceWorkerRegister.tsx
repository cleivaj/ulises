"use client";

import { useEffect } from "react";
import { isNativePlatform, isTauriPlatform } from "@/lib/platform";

/** Regista o service worker apenas no bundle de produção (nunca em `next dev`). */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    // Na app nativa os assets são locais e mudam com cada APK; um SW antigo
    // podia servir chunks da versão anterior. Desligado dentro do Capacitor.
    if (isNativePlatform() || isTauriPlatform()) return;
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;

    const register = () => {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // PWA offline é opcional; falhas de registo não afetam a app.
      });
    };

    if (document.readyState === "complete") {
      register();
      return;
    }
    window.addEventListener("load", register, { once: true });
    return () => window.removeEventListener("load", register);
  }, []);

  return null;
}
