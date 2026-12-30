"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Download, ExternalLink, Loader2, X } from "lucide-react";
import type { MobileLatestReleaseDTO } from "@ulises/shared";
import { apiFetch } from "@/lib/api";
import { nativePlatform, openExternalUrl } from "@/lib/platform";
import { localFiles } from "@/lib/localFiles";

interface UpdateState extends MobileLatestReleaseDTO {
  currentVersion: string;
}

type UpdateStage = "idle" | "downloading" | "installing" | "permission" | "installer";

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  return "Could not install the update. Please try again.";
}

/**
 * Verificação e instalação automática de atualizações da APK Android (sem Play Store).
 *
 * Consulta `GET /api/v1/mobile/latest` e compara o `versionCode` com o build
 * instalado (`App.getInfo().build`). Quando há versão nova, descarrega o APK
 * dentro da app (com progresso), abre o instalador do Android via FileProvider
 * e, se necessário, pede permissão de "instalar apps desconhecidas".
 *
 * Só existe dentro da app nativa Android — na web não renderiza nada.
 */
export function MobileUpdatePrompt() {
  const [update, setUpdate] = useState<UpdateState | null>(null);
  const [stage, setStage] = useState<UpdateStage>("idle");
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const checkingRef = useRef(false);
  const busyRef = useRef(false);
  const dismissedBuildRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const stageRef = useRef<UpdateStage>("idle");
  const updateRef = useRef<UpdateState | null>(null);
  const tryInstallRef = useRef<(openSettings: boolean) => Promise<void>>(
    async () => undefined,
  );

  updateRef.current = update;

  const setUpdateStage = (next: UpdateStage) => {
    stageRef.current = next;
    setStage(next);
  };

  const checkForUpdate = useCallback(async () => {
    if (checkingRef.current || busyRef.current) return;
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

  // Tenta abrir o instalador com o APK já descarregado. Se ainda não houver
  // permissão de "unknown sources", opcionalmente abre as definições.
  const tryInstallDownloaded = async (openSettings: boolean) => {
    const current = updateRef.current;
    if (!current) return;
    setError(null);
    setUpdateStage("installing");
    try {
      const result = await localFiles.installDownloadedApk(current.version, openSettings);
      if (result.started) {
        setUpdateStage("installer");
      } else if (result.needsPermission) {
        setUpdateStage("permission");
      } else {
        busyRef.current = false;
        setUpdateStage("idle");
      }
    } catch (err) {
      busyRef.current = false;
      setUpdateStage("idle");
      setError(errorMessage(err));
    }
  };
  tryInstallRef.current = tryInstallDownloaded;

  const handleInstall = async () => {
    if (!update || busyRef.current) return;
    busyRef.current = true;
    setError(null);
    setProgress(0);
    setUpdateStage("downloading");
    try {
      await localFiles.downloadApkUpdate(update.apkUrl, update.version);
      setProgress(100);
      await tryInstallDownloaded(true);
    } catch (err) {
      busyRef.current = false;
      setUpdateStage("idle");
      setProgress(null);
      setError(errorMessage(err));
    }
  };

  useEffect(() => {
    if (nativePlatform() !== "android") return;
    mountedRef.current = true;
    void checkForUpdate();

    let removed = false;
    let removeListener: (() => void) | null = null;
    let removeProgress: (() => void) | null = null;
    void (async () => {
      try {
        const off = await localFiles.addApkUpdateProgressListener((event) => {
          if (!mountedRef.current) return;
          if (event.phase === "downloading" && event.total > 0) {
            setProgress(
              Math.min(100, Math.round((event.downloaded / event.total) * 100)),
            );
          }
        });
        if (removed) off();
        else removeProgress = off;
      } catch {
        // Sem eventos de progresso: a UI fica com spinner indeterminado.
      }
      try {
        const { App } = await import("@capacitor/app");
        if (removed) return;
        const handle = await App.addListener("appStateChange", ({ isActive }) => {
          if (!isActive) return;
          const current = stageRef.current;
          if (current === "permission") {
            void tryInstallRef.current(false);
          } else if (current === "installer") {
            // Voltou ao app sem concluir a instalação: permite tentar de novo.
            busyRef.current = false;
            setUpdateStage("idle");
          } else if (!busyRef.current) {
            void checkForUpdate();
          }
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
      removeProgress?.();
    };
  }, [checkForUpdate]);

  if (!update) return null;

  const busy = stage !== "idle";
  const installing =
    stage === "downloading" || stage === "installing" || stage === "permission";

  const handleAction = () => {
    if (stage === "permission") {
      void tryInstallRef.current(true);
    } else {
      void handleInstall();
    }
  };

  const handleDismiss = () => {
    if (busy) return;
    dismissedBuildRef.current = update.build;
    setUpdate(null);
    setError(null);
  };

  const buttonLabel =
    stage === "downloading"
      ? `Installing… ${progress ?? 0}%`
      : stage === "installing"
        ? "Opening installer…"
        : stage === "permission"
          ? "Open settings"
          : stage === "installer"
            ? "Installer opened"
            : "Install update";

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-3 z-[70] mx-auto max-w-lg animate-scale-in rounded-2xl border border-indigo-200 bg-white p-4 shadow-2xl"
      style={{ bottom: "calc(0.75rem + var(--safe-bottom))" }}
    >
      <div className="flex items-start gap-3">
        <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
          {installing ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Download className="h-4 w-4" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-900">Update available</p>
          <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
            Ulises v{update.version} is ready (installed: v{update.currentVersion}). The APK is
            downloaded and installed inside the app.
          </p>
          {stage === "downloading" && (
            <div className="mt-2">
              <div className="h-1.5 overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full rounded-full bg-indigo-500 transition-all"
                  style={{ width: `${progress ?? 0}%` }}
                />
              </div>
              <p className="mt-1 text-[11px] text-slate-400">
                Downloading APK… {progress ?? 0}%
              </p>
            </div>
          )}
          {stage === "permission" && !error && (
            <p className="mt-1 text-[11px] leading-relaxed text-amber-700">
              Allow “Install unknown apps” for Ulises in the settings screen, then return here
              — the installer opens automatically.
            </p>
          )}
          {stage === "installer" && !error && (
            <p className="mt-1 text-[11px] leading-relaxed text-emerald-600">
              Confirm the installation in the Android prompt.
            </p>
          )}
          {error && (
            <>
              <p className="mt-1 break-words text-xs text-rose-600">{error}</p>
              <button
                type="button"
                onClick={() => void openExternalUrl(update.apkUrl)}
                className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 hover:text-indigo-500"
              >
                <ExternalLink className="h-3 w-3" /> Open APK in browser instead
              </button>
            </>
          )}
          <div className="mt-3 flex items-center gap-2">
            <button
              type="button"
              onClick={handleAction}
              disabled={busy && stage !== "permission"}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {installing && stage !== "permission" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              {buttonLabel}
            </button>
            <button
              type="button"
              onClick={handleDismiss}
              disabled={busy}
              className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Later
            </button>
          </div>
        </div>
        <button
          type="button"
          onClick={handleDismiss}
          disabled={busy}
          aria-label="Dismiss update"
          className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
