"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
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
import { isLocalFilesAvailable, localFiles } from "@/lib/localFiles";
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

export function LocalExplorer({
  onOpenMenu,
  onUploadToCloud,
}: {
  onOpenMenu: () => void;
  onUploadToCloud: (entries: LocalEntry[], parentId: string | null) => void;
}) {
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
    async (uri: string, nextCrumbs: LocalCrumb[]) => {
      setLoading(true);
      setError(null);
      try {
        const list = await localFiles.list(uri);
        setCrumbs(nextCrumbs);
        setEntries(list);
        setSelected(new Set());
      } catch (err) {
        setError(getErrorMessage(err));
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  const loadRoots = useCallback(async (openSingleRoot = true) => {
    if (!isLocalFilesAvailable()) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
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
  }, []);

  useEffect(() => {
    void loadRoots(true);
  }, [loadRoots]);

  const refresh = () => {
    if (currentUri) void loadDirectory(currentUri, crumbs);
    else void loadRoots(false);
  };

  const goToRoots = () => {
    void loadRoots(false);
  };

  const openEntry = (entry: LocalEntry) => {
    if (entry.isDirectory) {
      void loadDirectory(entry.uri, [...crumbs, { uri: entry.uri, name: entry.name }]);
    } else {
      toggleSelected(entry.uri);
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

  const handleAddRoot = async () => {
    setBusy(true);
    setError(null);
    try {
      const added = await localFiles.addRoot();
      if (!added) return;
      const list = await localFiles.listRoots();
      setRoots(list);
      await loadDirectory(added.uri, [{ uri: added.uri, name: added.name }]);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveRoot = async (root: LocalRoot) => {
    if (!window.confirm(`Remove access to "${root.name}"? Files stay on your device.`)) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await localFiles.removeRoot(root.uri);
      const list = await localFiles.listRoots();
      setRoots(list);
      if (crumbs[0]?.uri === root.uri) {
        setCrumbs([]);
        setEntries([]);
        setSelected(new Set());
      } else if (currentUri) {
        await loadDirectory(currentUri, crumbs);
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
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

  const title = current ? current.name : "Local files";
  const subtitle = current
    ? `${entries.length} ${entries.length === 1 ? "item" : "items"} on this device`
    : `${roots.length} ${roots.length === 1 ? "location" : "locations"} · choose a folder to browse`;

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

  const renderRoots = () => {
    if (roots.length === 0) {
      return (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-white/60 px-6 py-14 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50">
            <HardDrive className="h-7 w-7 text-indigo-500" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-slate-800">Connect a local folder</h2>
          <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-slate-500">
            Android only lets apps see folders you explicitly pick. Choose a folder such as
            Downloads, Documents or Pictures — Ulises will only access what is inside the folders
            you grant.
          </p>
          <button
            type="button"
            onClick={() => void handleAddRoot()}
            disabled={busy}
            className={`${btnPrimary} mt-5`}
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FolderPlus className="h-4 w-4" />}
            Choose folder on device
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
                  <FolderOpen className="h-5 w-5 text-amber-500" />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-slate-800">
                    {root.name}
                  </span>
                  <span className="mt-0.5 block text-xs text-slate-400">Local folder</span>
                </span>
              </button>
              <button
                type="button"
                title="Remove access"
                aria-label={`Remove access to ${root.name}`}
                disabled={busy}
                onClick={() => void handleRemoveRoot(root)}
                className={`${iconBtn} hover:bg-rose-50 hover:text-rose-600`}
              >
                <X className="h-4 w-4" />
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
                  onClick={() => openEntry(entry)}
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
                      {entry.isDirectory ? `Folder · ${entryDate(entry)}` : `${formatBytes(entry.size)} · ${entryDate(entry)}`}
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
              current ? "text-slate-500 hover:bg-slate-100 hover:text-slate-800" : "font-medium text-slate-800"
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
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleAddRoot()}
              disabled={busy}
              className={btnSecondary}
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FolderPlus className="h-4 w-4" />}
              Add folder
            </button>
            {currentUri && (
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
            )}
          </div>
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

        {currentUri && selectedEntries.length > 0 && (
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

        {currentUri && files.length > 0 && selectedEntries.length === 0 && (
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
