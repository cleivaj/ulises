"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Download, Loader2, RefreshCw, X } from "lucide-react";
import type { DesktopLatestReleaseDTO } from "@ulises/shared";
import { apiFetch } from "@/lib/api";
import {
  invokeTauriCommand,
  isTauriPlatform,
} from "@/lib/platform";

interface DesktopUpdateState {
  currentVersion: string;
  latest: DesktopLatestReleaseDTO;
}

type InstallStage = "idle" | "downloading" | "installing" | "restarting";

function parseVersion(version: string): [number, number, number] {
  const match = /^(\d+)\.(\d+)\.(\d+)/.exec(version.trim());
  if (!match) return [0, 0, 0];
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function isNewerVersion(candidate: string, current: string): boolean {
  const a = parseVersion(candidate);
  const b = parseVersion(current);
  for (let i = 0; i < 3; i++) {
    if (a[i] > b[i]) return true;
    if (a[i] < b[i]) return false;
  }
  return false;
}

/**
 * Verificação automática de atualizações da app desktop Tauri (AppImage).
 * Consulta `GET /api/v1/desktop/latest` e descarrega/substitui o AppImage
 * diretamente (sem browser/GitHub): o comando Rust `install_desktop_update`
 * valida o ficheiro, substitui o AppImage atual e a app reinicia.
 */
export function DesktopUpdatePrompt() {
  const [update, setUpdate] = useState<DesktopUpdateState | null>(null);
  const [stage, setStage] = useState<InstallStage>("idle");
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const dismissedVersionRef = useRef<string | null>(null);
  const checkingRef = useRef(false);
  const busyRef = useRef(false);
  const mountedRef = useRef(true);

  const checkForUpdate = useCallback(async () => {
    if (checkingRef.current || busyRef.current || !isTauriPlatform()) return;
    checkingRef.current = true;
    try {
      const [installed, latest] = await Promise.all([
        invokeTauriCommand<string>("app_version"),
        apiFetch<DesktopLatestReleaseDTO>("/desktop/latest", {
          auth: false,
          workspace: false,
        }),
      ]);
      if (!mountedRef.current) return;
      if (!latest.version || !isNewerVersion(latest.version, installed)) {
        setUpdate(null);
        return;
      }
      if (dismissedVersionRef.current === latest.version) return;
      setUpdate({ currentVersion: installed, latest });
    } catch {
      // offline / API indisponível: tenta no próximo foco/intervalo
    } finally {
      checkingRef.current = false;
    }
  }, []);

  useEffect(() => {
    if (!isTauriPlatform()) return;
    mountedRef.current = true;
    void checkForUpdate();
    const onFocus = () => void checkForUpdate();
    window.addEventListener("focus", onFocus);
    const interval = window.setInterval(() => void checkForUpdate(), 30 * 60 * 1000);
    return () => {
      mountedRef.current = false;
      window.removeEventListener("focus", onFocus);
      window.clearInterval(interval);
    };
  }, [checkForUpdate]);

  if (!update) return null;

  const busy = stage !== "idle";

  const handleInstall = async () => {
    if (!update || busyRef.current) return;
    busyRef.current = true;
    setError(null);
    setStage("downloading");
    setProgress(0);
    let unlisten: (() => void) | null = null;
    try {
      const { listen } = await import("@tauri-apps/api/event");
      unlisten = await listen<{
        phase: string;
        downloaded: number;
        total: number | null;
      }>("desktop-update-progress", (event) => {
        const payload = event.payload;
        if (payload.phase === "downloading") {
          if (payload.total && payload.total > 0) {
            setProgress(
              Math.min(100, Math.round((payload.downloaded / payload.total) * 100)),
            );
          }
        } else if (payload.phase === "installing") {
          setStage("installing");
          setProgress(100);
        }
      });
      await invokeTauriCommand("install_desktop_update", {
        url: update.latest.downloadUrl,
      });
      if (unlisten) {
        unlisten();
        unlisten = null;
      }
      setStage("restarting");
      setProgress(100);
      await new Promise((resolve) => window.setTimeout(resolve, 700));
      await invokeTauriCommand("restart_desktop_app");
    } catch (err) {
      busyRef.current = false;
      setStage("idle");
      setProgress(null);
      const message =
        err instanceof Error
          ? err.message
          : typeof err === "string"
            ? err
            : "Could not install the update. Please try again.";
      setError(message);
    } finally {
      if (unlisten) unlisten();
    }
  };

  const dismiss = () => {
    if (busy) return;
    dismissedVersionRef.current = update.latest.version;
    setUpdate(null);
    setError(null);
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
          {busy ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Download className="h-4 w-4" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-900">Desktop update available</p>
          <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
            Ulises Desktop v{update.latest.version} is available (installed: v
            {update.currentVersion}). The AppImage is downloaded and installed
            automatically, then the app restarts.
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
                Downloading update… {progress ?? 0}%
              </p>
            </div>
          )}
          {stage === "installing" && (
            <p className="mt-1 text-[11px] text-slate-500">Installing AppImage…</p>
          )}
          {stage === "restarting" && (
            <p className="mt-1 text-[11px] text-emerald-600">
              Update installed. Restarting…
            </p>
          )}
          {error && <p className="mt-1 break-words text-xs text-rose-600">{error}</p>}
          <div className="mt-3 flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleInstall()}
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {stage === "restarting" ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              ) : busy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              {stage === "downloading"
                ? `Installing… ${progress ?? 0}%`
                : stage === "installing"
                  ? "Installing…"
                  : stage === "restarting"
                    ? "Restarting…"
                    : "Install update"}
            </button>
            <button
              type="button"
              onClick={dismiss}
              disabled={busy}
              className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Later
            </button>
          </div>
        </div>
        <button
          type="button"
          onClick={dismiss}
          disabled={busy}
          aria-label="Dismiss desktop update"
          className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
