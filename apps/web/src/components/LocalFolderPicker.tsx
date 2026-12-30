"use client";

import { ChevronRight, Folder, FolderOpen, HardDrive, Loader2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { LocalEntry, LocalRoot } from "@/lib/localFiles";
import { localFiles } from "@/lib/localFiles";
import { getErrorMessage } from "@/lib/api";
import { btnPrimary, btnSecondary } from "@/lib/styles";
import { Modal } from "./Modal";

interface LocalCrumb {
  uri: string;
  name: string;
}

export function LocalFolderPicker({
  open,
  title,
  onClose,
  onSelect,
  confirmLabel = "Save here",
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  onSelect: (parentUri: string, label: string) => Promise<void>;
  confirmLabel?: string;
}) {
  const [roots, setRoots] = useState<LocalRoot[]>([]);
  const [crumbs, setCrumbs] = useState<LocalCrumb[]>([]);
  const [folders, setFolders] = useState<LocalEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [accessGranted, setAccessGranted] = useState<boolean | null>(null);
  const [requesting, setRequesting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const current = crumbs[crumbs.length - 1] ?? null;

  const loadFolders = useCallback(async (uri: string, nextCrumbs: LocalCrumb[]) => {
    setLoading(true);
    setError(null);
    try {
      const entries = await localFiles.list(uri);
      setCrumbs(nextCrumbs);
      setFolders(entries.filter((entry) => entry.isDirectory));
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  const loadRoots = useCallback(async () => {
    setLoading(true);
    setError(null);
    setCrumbs([]);
    setFolders([]);
    try {
      const granted = await localFiles.getAllFilesAccess();
      setAccessGranted(granted);
      if (!granted) {
        setRoots([]);
        return;
      }
      const list = await localFiles.listRoots();
      setRoots(list);
      if (list.length === 1) {
        const root = list[0];
        const entries = await localFiles.list(root.uri);
        setCrumbs([{ uri: root.uri, name: root.name }]);
        setFolders(entries.filter((entry) => entry.isDirectory));
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setBusy(false);
    setRequesting(false);
    setError(null);
    void loadRoots();
  }, [open, loadRoots]);

  // Ao voltar das Definições do Android, revalida o acesso.
  useEffect(() => {
    if (!open || accessGranted !== false) return;
    const onFocus = () => void loadRoots();
    const onVisibility = () => {
      if (document.visibilityState === "visible") void loadRoots();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [open, accessGranted, loadRoots]);

  const requestAccess = async () => {
    setRequesting(true);
    setError(null);
    try {
      await localFiles.requestAllFilesAccess();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setRequesting(false);
    }
  };

  const confirm = async () => {
    if (!current) return;
    setBusy(true);
    setError(null);
    try {
      await onSelect(current.uri, current.name);
      onClose();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const goToRoots = () => {
    setCrumbs([]);
    setFolders([]);
    setError(null);
  };

  return (
    <Modal open={open} title={title} onClose={onClose} maxWidth="max-w-lg">
      <div className="flex items-center gap-1 overflow-x-auto pb-1 text-sm">
        <button
          type="button"
          onClick={goToRoots}
          disabled={busy}
          className={`flex shrink-0 items-center gap-1.5 rounded-lg px-2 py-1 transition ${
            crumbs.length === 0
              ? "font-medium text-slate-800"
              : "text-slate-500 hover:bg-slate-100 hover:text-slate-800"
          }`}
        >
          <HardDrive className="h-3.5 w-3.5" /> Local
        </button>
        {crumbs.map((crumb, index) => {
          const isLast = index === crumbs.length - 1;
          return (
            <div key={crumb.uri} className="flex shrink-0 items-center gap-1">
              <ChevronRight className="h-3.5 w-3.5 text-slate-300" />
              <button
                type="button"
                disabled={isLast || busy}
                onClick={() => void loadFolders(crumb.uri, crumbs.slice(0, index + 1))}
                className={`flex items-center gap-1.5 rounded-lg px-2 py-1 transition ${
                  isLast
                    ? "font-medium text-slate-800"
                    : "text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                }`}
              >
                <span className="max-w-[10rem] truncate">{crumb.name}</span>
              </button>
            </div>
          );
        })}
      </div>

      <div className="mt-2 h-64 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/60 p-1.5">
        {loading ? (
          <div className="flex h-full items-center justify-center text-sm text-slate-400">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading folders…
          </div>
        ) : accessGranted === false ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 px-4 text-center text-sm text-slate-500">
            <HardDrive className="h-6 w-6 text-slate-300" />
            <p>All files access is needed to save into device folders.</p>
            <button
              type="button"
              onClick={() => void requestAccess()}
              disabled={requesting}
              className={btnSecondary}
            >
              {requesting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FolderOpen className="h-4 w-4" />
              )}
              Grant all files access
            </button>
          </div>
        ) : roots.length === 0 ? (
          <div className="flex h-full items-center justify-center text-sm text-slate-400">
            No storage available
          </div>
        ) : crumbs.length === 0 ? (
          <ul className="space-y-0.5">
            {roots.map((root) => (
              <li key={root.uri}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void loadFolders(root.uri, [{ uri: root.uri, name: root.name }])}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm text-slate-700 transition hover:bg-white hover:shadow-sm"
                >
                  <HardDrive className="h-4.5 w-4.5 shrink-0 text-amber-500" />
                  <span className="truncate">{root.name}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : folders.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-1 text-sm text-slate-400">
            <Folder className="h-6 w-6 text-slate-300" />
            No subfolders here — you can save in this folder
          </div>
        ) : (
          <ul className="space-y-0.5">
            {folders.map((folder) => (
              <li key={folder.uri}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void loadFolders(folder.uri, [
                      ...crumbs,
                      { uri: folder.uri, name: folder.name },
                    ])
                  }
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm text-slate-700 transition hover:bg-white hover:shadow-sm"
                >
                  <Folder
                    className="h-4.5 w-4.5 shrink-0 text-amber-500"
                    fill="currentColor"
                    fillOpacity={0.16}
                  />
                  <span className="truncate">{folder.name}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {error && <p className="mt-2 text-sm text-rose-600">{error}</p>}

      <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
        <button type="button" onClick={onClose} disabled={busy} className={btnSecondary}>
          Cancel
        </button>
        <button
          type="button"
          onClick={() => void confirm()}
          disabled={!current || busy || loading}
          className={btnPrimary}
        >
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
