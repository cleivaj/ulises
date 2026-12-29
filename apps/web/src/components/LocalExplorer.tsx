"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  CloudUpload,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Loader2,
  Menu,
  Pencil,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import type { LocalEntry, LocalRoot } from "@/lib/localFiles";
import {
  fileUriFromPath,
  isLocalFilesAvailable,
  localFiles,
  pathFromFileUri,
} from "@/lib/localFiles";
import { getErrorMessage } from "@/lib/api";
import { formatBytes, formatDate } from "@/lib/format";
import { btnPrimary, btnSecondary, iconBtn } from "@/lib/styles";
import { FileTypeIcon } from "./FileTypeIcon";
import { FolderPicker } from "./FolderPicker";
import { PromptModal } from "./PromptModal";

interface LocalCrumb {
  uri: string;
  name: string;
}

function entryDate(entry: LocalEntry): string {
  if (!entry.lastModified) return "—";
  return formatDate(new Date(entry.lastModified).toISOString());
}

function parentPath(path: string): string {
  const index = path.lastIndexOf("/");
  return index <= 0 ? "/" : path.slice(0, index);
}

export function LocalExplorer({
  onOpenMenu,
  onUploadToCloud,
  externalUri,
  onExternalUriHandled,
}: {
  onOpenMenu: () => void;
  onUploadToCloud: (entries: LocalEntry[], parentId: string | null) => void;
  externalUri?: string | null;
  onExternalUriHandled?: () => void;
}) {
  const [accessGranted, setAccessGranted] = useState<boolean | null>(null);
  const [accessBusy, setAccessBusy] = useState(false);
  const [accessHint, setAccessHint] = useState(false);
  const accessGrantedRef = useRef<boolean | null>(null);
  const [roots, setRoots] = useState<LocalRoot[]>([]);
  const [crumbs, setCrumbs] = useState<LocalCrumb[]>([]);
  const [entries, setEntries] = useState<LocalEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [folderBusy, setFolderBusy] = useState(false);
  const [folderError, setFolderError] = useState<string | null>(null);
  const [renameTarget, setRenameTarget] = useState<LocalEntry | null>(null);
  const [renameBusy, setRenameBusy] = useState(false);
  const [renameError, setRenameError] = useState<string | null>(null);
  const [uploadPickerOpen, setUploadPickerOpen] = useState(false);

  const available = isLocalFilesAvailable();
  const current = crumbs[crumbs.length - 1] ?? null;
  const currentUri = current?.uri ?? null;

  const loadDirectory = useCallback(
    async (uri: string, nextCrumbs: LocalCrumb[], selectUri?: string) => {
      setLoading(true);
      setError(null);
      try {
        const list = await localFiles.list(uri);
        setCrumbs(nextCrumbs);
        setEntries(list);
        setSelected(
          selectUri && list.some((entry) => entry.uri === selectUri)
            ? new Set([selectUri])
            : new Set(),
        );
      } catch (err) {
        setError(getErrorMessage(err));
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  const loadStorage = useCallback(
    async (openSingleRoot = true) => {
      if (!isLocalFilesAvailable()) {
        setAccessGranted(false);
        setLoading(false);
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const granted = await localFiles.getAllFilesAccess();
        setAccessGranted(granted);
        accessGrantedRef.current = granted;
        if (!granted) {
          setAccessHint(false);
          setRoots([]);
          setCrumbs([]);
          setEntries([]);
          setSelected(new Set());
          return;
        }
        setAccessHint(false);
        const list = await localFiles.listRoots();
        setRoots(list);
        setSelected(new Set());
        if (openSingleRoot && list.length === 1) {
          const root = list[0];
          const children = await localFiles.list(root.uri);
          setCrumbs([{ uri: root.uri, name: root.name }]);
          setEntries(children);
        } else {
          setCrumbs([]);
          setEntries([]);
        }
      } catch (err) {
        setError(getErrorMessage(err));
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    void loadStorage(true);
  }, [loadStorage]);

  // Depois de o utilizador ligar "All files access" nas Definições, ao voltar
  // à app revalidamos automaticamente e carregamos o armazenamento.
  useEffect(() => {
    let disposed = false;
    let removeListener: (() => void) | null = null;
    const recheck = () => {
      if (!accessGrantedRef.current) void loadStorage(true);
    };
    const onFocus = () => recheck();
    const onVisibility = () => {
      if (document.visibilityState === "visible") recheck();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    void (async () => {
      try {
        const { App } = await import("@capacitor/app");
        if (disposed) return;
        const handle = await App.addListener("appStateChange", ({ isActive }) => {
          if (isActive) recheck();
        });
        if (disposed) {
          void handle.remove();
          return;
        }
        removeListener = () => {
          void handle.remove();
        };
      } catch {
        // sem listener nativo; ficam os eventos web
      }
    })();
    return () => {
      disposed = true;
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
      removeListener?.();
    };
  }, [loadStorage]);

  const handleRequestAccess = async () => {
    setAccessBusy(true);
    setError(null);
    try {
      await localFiles.requestAllFilesAccess();
      setAccessHint(true);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setAccessBusy(false);
    }
  };

  const handleIncomingUri = useCallback(
    async (rawUrl: string) => {
      setError(null);
      try {
        const resolved = await localFiles.resolveExternalPath(rawUrl);
        if (!resolved.path || !resolved.exists) {
          setError("Only files stored on this device can be opened from other apps.");
          return;
        }
        const list = await localFiles.listRoots();
        setRoots(list);
        const targetDir = resolved.isDirectory ? resolved.path : parentPath(resolved.path);
        const root = list.find((item) => {
          const rootPath = pathFromFileUri(item.uri);
          return rootPath && (targetDir === rootPath || targetDir.startsWith(`${rootPath}/`));
        });
        const rootPath = root ? pathFromFileUri(root.uri) : null;
        if (!root || !rootPath) {
          setError("This location is not on a storage volume accessible to Ulises.");
          return;
        }
        const nextCrumbs: LocalCrumb[] = [{ uri: root.uri, name: root.name }];
        const relative = targetDir === rootPath ? "" : targetDir.slice(rootPath.length + 1);
        let currentPath = rootPath;
        for (const segment of relative.split("/").filter(Boolean)) {
          currentPath = `${currentPath}/${segment}`;
          nextCrumbs.push({ uri: fileUriFromPath(currentPath), name: segment });
        }
        await loadDirectory(
          fileUriFromPath(targetDir),
          nextCrumbs,
          resolved.isDirectory ? undefined : fileUriFromPath(resolved.path),
        );
      } catch (err) {
        setError(getErrorMessage(err));
      }
    },
    [loadDirectory],
  );

  useEffect(() => {
    if (!externalUri || accessGranted !== true) return;
    let cancelled = false;
    void (async () => {
      await handleIncomingUri(externalUri);
      if (!cancelled) onExternalUriHandled?.();
    })();
    return () => {
      cancelled = true;
    };
  }, [externalUri, accessGranted, handleIncomingUri, onExternalUriHandled]);

  const refresh = () => {
    if (currentUri) void loadDirectory(currentUri, crumbs);
    else void loadStorage(false);
  };

  const goToRoots = () => {
    void loadStorage(false);
  };

  const openEntry = async (entry: LocalEntry) => {
    if (entry.isDirectory) {
      void loadDirectory(entry.uri, [...crumbs, { uri: entry.uri, name: entry.name }]);
      return;
    }
    setError(null);
    try {
      await localFiles.openFile(entry.uri, entry.mimeType);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const goToCrumb = (index: number) => {
    if (index < 0) {
      goToRoots();
      return;
    }
    const next = crumbs.slice(0, index + 1);
    if (next.length) void loadDirectory(next[next.length - 1].uri, next);
  };

  const toggleSelected = (uri: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(uri)) next.delete(uri);
      else next.add(uri);
      return next;
    });
  };

  const files = useMemo(() => entries.filter((entry) => !entry.isDirectory), [entries]);
  const selectedEntries = useMemo(
    () => files.filter((entry) => selected.has(entry.uri)),
    [files, selected],
  );
  const allFilesSelected = files.length > 0 && files.every((entry) => selected.has(entry.uri));

  const toggleSelectAll = () => {
    if (allFilesSelected) {
      setSelected(new Set());
    } else {
      setSelected(new Set(files.map((entry) => entry.uri)));
    }
  };

  const createFolder = (name: string) => {
    if (!currentUri) return;
    setFolderBusy(true);
    setFolderError(null);
    void (async () => {
      try {
        await localFiles.createFolder(currentUri, name);
        setNewFolderOpen(false);
        await loadDirectory(currentUri, crumbs);
      } catch (err) {
        setFolderError(getErrorMessage(err));
      } finally {
        setFolderBusy(false);
      }
    })();
  };

  const renameEntry = (name: string) => {
    const target = renameTarget;
    if (!target) return;
    setRenameBusy(true);
    setRenameError(null);
    void (async () => {
      try {
        await localFiles.rename(target.uri, name);
        setRenameTarget(null);
        if (currentUri) await loadDirectory(currentUri, crumbs);
      } catch (err) {
        setRenameError(getErrorMessage(err));
      } finally {
        setRenameBusy(false);
      }
    })();
  };

  const deleteEntry = async (entry: LocalEntry) => {
    const question = entry.isDirectory
      ? `Delete folder "${entry.name}" and everything inside it? This cannot be undone.`
      : `Delete "${entry.name}"? This cannot be undone.`;
    if (!window.confirm(question)) return;
    setBusy(true);
    setError(null);
    try {
      await localFiles.delete(entry.uri);
      setSelected((prev) => {
        const next = new Set(prev);
        next.delete(entry.uri);
        return next;
      });
      if (currentUri) await loadDirectory(currentUri, crumbs);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const title = current
    ? current.name
    : accessGranted
      ? "Local files"
      : "Local files";
  const subtitle = !available
    ? "Android app only"
    : accessGranted === false
      ? "All files access needed"
      : current
        ? `${entries.length} ${entries.length === 1 ? "item" : "items"} on this device`
        : `${roots.length} ${roots.length === 1 ? "storage location" : "storage locations"}`;

  const rowIcon = (entry: LocalEntry) => (
    <FileTypeIcon
      item={{
        kind: entry.isDirectory ? "FOLDER" : "FILE",
        mimeType: entry.mimeType,
        name: entry.name,
      }}
      size={20}
    />
  );

  const renderPermissionScreen = () => (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-white/70 px-6 py-14 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-50">
        <HardDrive className="h-8 w-8 text-indigo-500" />
      </div>
      <h2 className="mt-4 text-lg font-semibold text-slate-800">
        Make Ulises your file manager
      </h2>
      <p className="mt-2 max-w-md text-sm leading-relaxed text-slate-500">
        To browse and manage all files on your phone — internal storage and SD card —
        without picking folders one by one, Android requires you to enable{" "}
        <span className="font-medium text-slate-700">All files access</span> for Ulises.
      </p>
      <button
        type="button"
        onClick={() => void handleRequestAccess()}
        disabled={accessBusy}
        className={`${btnPrimary} mt-5`}
      >
        {accessBusy ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <FolderOpen className="h-4 w-4" />
        )}
        Grant all files access
      </button>
      {accessHint && (
        <p className="mt-3 max-w-md text-xs leading-relaxed text-indigo-600">
          In the Android screen, enable “Allow access to manage all files” for Ulises,
          then come back — this screen updates automatically.
        </p>
      )}
      <p className="mt-4 max-w-md text-[11px] leading-relaxed text-slate-400">
        Path: Settings → Apps → Special app access → All files access → Ulises. You can
        revoke it at any time. Ulises only changes files when you ask.
      </p>
    </div>
  );

  const renderRoots = () => {
    if (roots.length === 0) {
      return (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-white/60 px-6 py-14 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100">
            <HardDrive className="h-7 w-7 text-slate-400" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-slate-800">No storage found</h2>
          <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-slate-500">
            Android did not report any accessible storage volume. Refresh or check that
            All files access is enabled for Ulises.
          </p>
          <button type="button" onClick={refresh} className={`${btnSecondary} mt-5`}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </button>
        </div>
      );
    }

    return (
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="divide-y divide-slate-100">
          {roots.map((root) => (
            <div
              key={root.uri}
              className="flex items-center gap-3 px-4 py-3 transition hover:bg-slate-50/80"
            >
              <button
                type="button"
                onClick={() => void loadDirectory(root.uri, [{ uri: root.uri, name: root.name }])}
                className="flex min-w-0 flex-1 items-center gap-3 rounded-lg text-left"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50">
                  <HardDrive className="h-5 w-5 text-amber-500" />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-slate-800">
                    {root.name}
                  </span>
                  <span className="mt-0.5 block text-xs text-slate-400">
                    Device storage · full access
                  </span>
                </span>
              </button>
            </div>
          ))}
        </div>
      </div>
    );
  };

  const renderEntries = () => {
    if (entries.length === 0) {
      return (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-white/60 px-6 py-14 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100">
            <FolderOpen className="h-7 w-7 text-slate-400" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-slate-800">This folder is empty</h2>
          <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-slate-500">
            Create a folder here or go back and choose another folder on your device.
          </p>
          <button
            type="button"
            onClick={() => {
              setFolderError(null);
              setNewFolderOpen(true);
            }}
            className={`${btnSecondary} mt-5`}
          >
            <FolderPlus className="h-4 w-4" /> New folder
          </button>
        </div>
      );
    }

    return (
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="divide-y divide-slate-100">
          {entries.map((entry) => {
            const checked = selected.has(entry.uri);
            return (
              <div
                key={entry.uri}
                className={`group flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-3 transition ${
                  checked ? "bg-indigo-50/70" : "hover:bg-slate-50/80"
                }`}
              >
                {entry.isDirectory ? (
                  <span className="h-4 w-4 shrink-0" aria-hidden="true" />
                ) : (
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleSelected(entry.uri)}
                    aria-label={`Select ${entry.name}`}
                    className="h-4 w-4 shrink-0 accent-indigo-600"
                  />
                )}
                <button
                  type="button"
                  onClick={() => void openEntry(entry)}
                  className="flex min-w-0 flex-1 items-center gap-3 rounded-lg text-left focus-visible:outline-none"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-slate-100/80">
                    {rowIcon(entry)}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-slate-800">
                      {entry.name}
                    </span>
                    <span className="mt-0.5 block text-xs text-slate-400">
                      {entry.isDirectory
                        ? `Folder · ${entryDate(entry)}`
                        : `${formatBytes(entry.size)} · ${entryDate(entry)}`}
                    </span>
                  </span>
                </button>

                <div className="flex shrink-0 items-center gap-0.5">
                  <button
                    type="button"
                    title="Rename"
                    aria-label={`Rename ${entry.name}`}
                    onClick={() => {
                      setRenameError(null);
                      setRenameTarget(entry);
                    }}
                    className={iconBtn}
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    title="Delete"
                    aria-label={`Delete ${entry.name}`}
                    onClick={() => void deleteEntry(entry)}
                    className={`${iconBtn} hover:bg-rose-50 hover:text-rose-600`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <>
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-slate-200 bg-white/85 px-3 backdrop-blur sm:px-5">
        <button
          type="button"
          onClick={onOpenMenu}
          aria-label="Open menu"
          className={`${iconBtn} md:hidden`}
        >
          <Menu className="h-5 w-5" />
        </button>

        <nav aria-label="Local breadcrumb" className="flex min-w-0 flex-1 items-center gap-0.5 text-sm">
          <button
            type="button"
            onClick={goToRoots}
            className={`flex shrink-0 items-center gap-1.5 rounded-lg px-2 py-1 transition ${
              current
                ? "text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                : "font-medium text-slate-800"
            }`}
          >
            <HardDrive className="h-3.5 w-3.5" />
            Local
          </button>
          {crumbs.map((crumb, index) => {
            const isLast = index === crumbs.length - 1;
            return (
              <div key={crumb.uri} className="flex min-w-0 items-center gap-0.5">
                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-300" />
                <button
                  type="button"
                  disabled={isLast}
                  onClick={() => goToCrumb(index)}
                  className={`flex min-w-0 items-center rounded-lg px-2 py-1 transition ${
                    isLast
                      ? "font-medium text-slate-800"
                      : "text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                  }`}
                >
                  <span className="max-w-[9rem] truncate sm:max-w-xs">{crumb.name}</span>
                </button>
              </div>
            );
          })}
        </nav>

        <button
          type="button"
          title="Refresh"
          aria-label="Refresh"
          onClick={refresh}
          className={iconBtn}
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
        </button>
      </header>

      <section className="relative flex-1 overflow-y-auto">
        <div className="flex flex-col gap-3 px-4 pb-4 pt-5 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <h1 className="truncate text-lg font-semibold tracking-tight text-slate-900">{title}</h1>
            <p className="mt-0.5 truncate text-xs text-slate-500">{subtitle}</p>
          </div>
          {accessGranted && currentUri && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setFolderError(null);
                  setNewFolderOpen(true);
                }}
                className={btnSecondary}
              >
                <FolderPlus className="h-4 w-4" /> New folder
              </button>
            </div>
          )}
        </div>

        {error && (
          <div className="mx-4 mb-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700 sm:mx-6">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <p className="min-w-0 flex-1 break-words">{error}</p>
            <button
              type="button"
              onClick={() => setError(null)}
              aria-label="Dismiss error"
              className="rounded-md p-0.5 text-rose-400 hover:bg-rose-100 hover:text-rose-600"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {accessGranted && currentUri && selectedEntries.length > 0 && (
          <div className="mx-4 mb-4 flex flex-wrap items-center gap-2 rounded-2xl border border-indigo-200 bg-indigo-50/70 px-3.5 py-2.5 sm:mx-6">
            <p className="min-w-0 flex-1 text-sm font-medium text-indigo-900">
              {selectedEntries.length} {selectedEntries.length === 1 ? "file" : "files"} selected
            </p>
            <button
              type="button"
              onClick={toggleSelectAll}
              className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-indigo-700 transition hover:bg-indigo-100"
            >
              {allFilesSelected ? "Clear" : "Select all"}
            </button>
            <button
              type="button"
              onClick={() => setUploadPickerOpen(true)}
              className={btnPrimary}
            >
              <CloudUpload className="h-4 w-4" /> Upload to Cloud
            </button>
          </div>
        )}

        {accessGranted && currentUri && files.length > 0 && selectedEntries.length === 0 && (
          <div className="mx-4 mb-3 flex justify-end sm:mx-6">
            <button
              type="button"
              onClick={toggleSelectAll}
              className="text-xs font-medium text-indigo-600 transition hover:text-indigo-500"
            >
              Select all files
            </button>
          </div>
        )}

        <div className="px-4 pb-24 sm:px-6">
          {!available ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-white/60 px-6 py-14 text-center">
              <CheckCircle2 className="h-8 w-8 text-slate-300" />
              <h2 className="mt-3 text-base font-semibold text-slate-800">
                Local files are available in the Android app
              </h2>
              <p className="mt-1.5 max-w-sm text-sm text-slate-500">
                Install the Ulises APK on your phone to browse and manage files on your device.
              </p>
            </div>
          ) : loading ? (
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="divide-y divide-slate-100">
                {Array.from({ length: 4 }).map((_, index) => (
                  <div key={index} className="flex items-center gap-3 px-4 py-4">
                    <div className="h-10 w-10 animate-pulse rounded-xl bg-slate-100" />
                    <div className="flex-1 space-y-2">
                      <div className="h-3.5 w-1/3 animate-pulse rounded bg-slate-100" />
                      <div className="h-3 w-1/5 animate-pulse rounded bg-slate-100" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : accessGranted === false ? (
            renderPermissionScreen()
          ) : currentUri ? (
            renderEntries()
          ) : (
            renderRoots()
          )}
        </div>
      </section>

      <PromptModal
        open={newFolderOpen}
        title="New local folder"
        label="Folder name"
        placeholder="e.g. Backups"
        confirmLabel="Create folder"
        busy={folderBusy}
        error={folderError}
        onClose={() => setNewFolderOpen(false)}
        onSubmit={createFolder}
      />

      <PromptModal
        open={!!renameTarget}
        title="Rename local item"
        label="New name"
        initialValue={renameTarget?.name ?? ""}
        confirmLabel="Rename"
        busy={renameBusy}
        error={renameError}
        onClose={() => {
          setRenameTarget(null);
          setRenameError(null);
        }}
        onSubmit={renameEntry}
      />

      <FolderPicker
        open={uploadPickerOpen}
        title={`Upload ${selectedEntries.length} ${selectedEntries.length === 1 ? "file" : "files"} to Cloud`}
        onClose={() => setUploadPickerOpen(false)}
        onSelect={async (parentId) => {
          const toUpload = selectedEntries;
          onUploadToCloud(toUpload, parentId);
          setUploadPickerOpen(false);
          setSelected(new Set());
        }}
      />
    </>
  );
}
