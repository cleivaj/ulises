"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Download, Loader2, X } from "lucide-react";
import type { DesktopLatestReleaseDTO } from "@ulises/shared";
import { apiFetch } from "@/lib/api";
import {
  invokeTauriCommand,
  isTauriPlatform,
  openExternalUrl,
} from "@/lib/platform";

interface DesktopUpdateState {
  currentVersion: string;
  latest: DesktopLatestReleaseDTO;
}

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
 * Consulta `GET /api/v1/desktop/latest` e abre o download no browser do
 * sistema através do Express (`/api/v1/desktop/appimage`) — sem GitHub login.
 * Só aparece dentro da app desktop.
 */
export function DesktopUpdatePrompt() {
  const [update, setUpdate] = useState<DesktopUpdateState | null>(null);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dismissedVersionRef = useRef<string | null>(null);
  const checkingRef = useRef(false);
  const mountedRef = useRef(true);

  const checkForUpdate = useCallback(async () => {
    if (checkingRef.current || !isTauriPlatform()) return;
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

  const handleDownload = async () => {
    setOpening(true);
    setError(null);
    try {
      await openExternalUrl(update.latest.downloadUrl);
    } catch {
      setError("Could not open the download in your browser. Please try again.");
    } finally {
      setOpening(false);
    }
  };

  const dismiss = () => {
    dismissedVersionRef.current = update.latest.version;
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
          <p className="text-sm font-semibold text-slate-900">Desktop update available</p>
          <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
            Ulises Desktop v{update.latest.version} is available (installed: v
            {update.currentVersion}). Download the AppImage from your server and
            replace the current one.
          </p>
          {error && <p className="mt-1 text-xs text-rose-600">{error}</p>}
          <div className="mt-3 flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleDownload()}
              disabled={opening}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {opening ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              Download AppImage
            </button>
            <button
              type="button"
              onClick={dismiss}
              className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
            >
              Later
            </button>
          </div>
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Dismiss desktop update"
          className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
