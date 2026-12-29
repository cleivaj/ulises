"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Download, Loader2, X } from "lucide-react";
import type { MobileLatestReleaseDTO } from "@ulises/shared";
import { apiFetch } from "@/lib/api";
import { nativePlatform, openExternalUrl } from "@/lib/platform";

interface UpdateState extends MobileLatestReleaseDTO {
  currentVersion: string;
}

/**
 * Verificação automática de atualizações da APK Android (sem Play Store).
 *
 * Ao abrir a app e sempre que volta do background consulta
 * `GET /api/v1/mobile/latest` (metadados da release rolling `android-latest`)
 * e compara o `versionCode` com o build instalado (`App.getInfo().build`).
 * Se houver uma versão mais recente mostra um banner com o botão de download
 * do APK; a instalação é feita pelo browser/gestor de downloads do Android.
 *
 * Só existe dentro da app nativa Android — na web não renderiza nada.
 */
export function MobileUpdatePrompt() {
  const [update, setUpdate] = useState<UpdateState | null>(null);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const checkingRef = useRef(false);
  const dismissedBuildRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  const checkForUpdate = useCallback(async () => {
    if (checkingRef.current) return;
    if (nativePlatform() !== "android") return;
    checkingRef.current = true;
    try {
      const { App } = await import("@capacitor/app");
      const info = await App.getInfo();
      const currentBuild = Number.parseInt(info.build, 10) || 0;
      const latest = await apiFetch<MobileLatestReleaseDTO>("/mobile/latest", {
        auth: false,
        workspace: false,
      });
      if (!mountedRef.current) return;
      if (latest.build <= 0 || currentBuild >= latest.build) {
        setUpdate(null);
        return;
      }
      if (dismissedBuildRef.current === latest.build) return;
      setUpdate({ ...latest, currentVersion: info.version });
    } catch {
      // Sem rede/API offline: tenta novamente no próximo arranque/resume.
    } finally {
      checkingRef.current = false;
    }
  }, []);

  useEffect(() => {
    if (nativePlatform() !== "android") return;
    mountedRef.current = true;
    void checkForUpdate();

    let removed = false;
    let removeListener: (() => void) | null = null;
    void (async () => {
      try {
        const { App } = await import("@capacitor/app");
        if (removed) return;
        const handle = await App.addListener("appStateChange", ({ isActive }) => {
          if (isActive) void checkForUpdate();
        });
        if (removed) {
          void handle.remove();
          return;
        }
        removeListener = () => {
          void handle.remove();
        };
      } catch {
        // Plugin indisponível: fica só a verificação inicial.
      }
    })();

    // Enquanto a app fica aberta muito tempo, revê a cada 30 minutos.
    const interval = window.setInterval(() => void checkForUpdate(), 30 * 60 * 1000);

    return () => {
      removed = true;
      mountedRef.current = false;
      window.clearInterval(interval);
      removeListener?.();
    };
  }, [checkForUpdate]);

  if (!update) return null;

  const handleUpdate = async () => {
    setOpening(true);
    setError(null);
    try {
      await openExternalUrl(update.apkUrl);
    } catch {
      setError("Could not open the download. Please try again.");
    } finally {
      setOpening(false);
    }
  };

  const handleDismiss = () => {
    dismissedBuildRef.current = update.build;
    setUpdate(null);
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-3 z-[70] mx-auto max-w-lg animate-scale-in rounded-2xl border border-indigo-200 bg-white p-4 shadow-2xl"
      style={{ bottom: "calc(0.75rem + var(--safe-bottom))" }}
    >
      <div className="flex items-start gap-3">
        <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
          <Download className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-900">Update available</p>
          <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
            Ulises v{update.version} is ready (installed: v{update.currentVersion}). Download the
            APK and install it to update.
          </p>
          {error && <p className="mt-1 text-xs text-rose-600">{error}</p>}
          <div className="mt-3 flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleUpdate()}
              disabled={opening}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {opening ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              Download update
            </button>
            <button
              type="button"
              onClick={handleDismiss}
              className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
            >
              Later
            </button>
          </div>
        </div>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss update"
          className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
