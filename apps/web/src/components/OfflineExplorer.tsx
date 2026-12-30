"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  CloudOff,
  ExternalLink,
  FileDown,
  FolderOpen,
  HardDriveDownload,
  Loader2,
  Menu,
  Pin,
  PinOff,
  RefreshCw,
  Share2,
  UploadCloud,
  X,
} from "lucide-react";
import type { OfflineEntry } from "@/lib/offline";
import {
  getOfflineChildren,
  getOfflineEntries,
  getOfflineRoots,
  getOfflineUsageBytes,
  getQueuedDownloadJobs,
  getQueuedUploadJobs,
  isOnline,
  removeQueuedDownloadJob,
  removeQueuedUploadJob,
  subscribeOfflineChanges,
  unpinOfflineRoot,
  type QueuedDownloadJob,
  type QueuedUploadJob,
} from "@/lib/offline";
import {
  isLocalFilesAvailable,
  localFiles,
  localPdfCacheKey,
} from "@/lib/localFiles";
import { getErrorMessage } from "@/lib/api";
import { formatBytes } from "@/lib/format";
import { btnPrimary, btnSecondary, iconBtn } from "@/lib/styles";
import { FileTypeIcon } from "./FileTypeIcon";
import { Modal } from "./Modal";
import { NativePdfPreview } from "./NativePdfPreview";

function entryIcon(entry: OfflineEntry) {
  return (
    <FileTypeIcon
      item={{
        kind: entry.kind,
        mimeType: entry.mimeType,
        name: entry.name,
      }}
      size={20}
    />
  );
}

export function OfflineExplorer({ onOpenMenu }: { onOpenMenu: () => void }) {
  const [entries, setEntries] = useState<OfflineEntry[]>([]);
  const [queuedUploads, setQueuedUploads] = useState<QueuedUploadJob[]>([]);
  const [queuedDownloads, setQueuedDownloads] = useState<QueuedDownloadJob[]>([]);
  const [online, setOnline] = useState(true);
  const [path, setPath] = useState<OfflineEntry[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [pdfTarget, setPdfTarget] = useState<OfflineEntry | null>(null);

  const sync = useCallback(() => {
    const nextEntries = getOfflineEntries();
    setEntries(nextEntries);
    setQueuedUploads(getQueuedUploadJobs());
    setQueuedDownloads(getQueuedDownloadJobs());
    setOnline(isOnline());
    setPath((prev) => {
      if (prev.length === 0) return prev;
      const next = prev
        .map((item) => nextEntries.find((entry) => entry.id === item.id))
        .filter((item): item is OfflineEntry => !!item);
      return next.length === prev.length ? next : [];
    });
  }, []);

  useEffect(() => {
    sync();
    const unsubscribe = subscribeOfflineChanges(sync);
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      unsubscribe();
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, [sync]);

  const roots = useMemo(() => getOfflineRoots(entries), [entries]);
  const current = path[path.length - 1] ?? null;
  const root = path[0] ?? null;
  const children = useMemo(
    () => (current && root && current.kind === "FOLDER" ? getOfflineChildren(entries, root.id, current.id) : []),
    [entries, current, root],
  );
  const usage = getOfflineUsageBytes(entries);
  const available = isLocalFilesAvailable();

  const openEntry = async (entry: OfflineEntry) => {
    if (entry.kind === "FOLDER") {
      setPath((prev) => [...prev, entry]);
      setError(null);
      return;
    }
    if (!entry.localUri) {
      setError("The offline copy of this file is missing.");
      return;
    }
    if (
      (entry.mimeType ?? "").toLowerCase() === "application/pdf" ||
      entry.name.toLowerCase().endsWith(".pdf")
    ) {
      setPdfTarget(entry);
      return;
    }
    setOpeningId(entry.id);
    setError(null);
    try {
      await localFiles.openFile(entry.localUri, entry.mimeType);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setOpeningId(null);
    }
  };

  const shareEntry = async (entry: OfflineEntry) => {
    if (!entry.localUri) return;
    setError(null);
    try {
      await localFiles.shareFiles([entry.localUri]);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const unpin = async (rootEntry: OfflineEntry) => {
    if (!window.confirm(`Remove offline copy of "${rootEntry.name}" from this device?`)) {
      return;
    }
    setBusyId(rootEntry.id);
    setError(null);
    try {
      await unpinOfflineRoot(rootEntry.id);
      setPath([]);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const title = current ? current.name : "Offline files";
  const subtitle = current
    ? `${children.length} ${children.length === 1 ? "item" : "items"} · available without internet`
    : `${roots.length} pinned · ${formatBytes(usage)} on device`;

  const queuedCount = queuedUploads.length + queuedDownloads.length;

  const renderQueued = () => {
    if (queuedCount === 0) return null;
    return (
      <div className="mb-5 rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
        <div className="flex items-center gap-2">
          <CloudOff className="h-4 w-4 text-amber-600" />
          <h2 className="text-sm font-semibold text-amber-900">
            Pending queue ({queuedCount})
          </h2>
          <span className="ml-auto text-[11px] text-amber-700">
            {online ? "sending…" : "will run when online"}
          </span>
        </div>
        <ul className="mt-3 space-y-1.5">
          {queuedUploads.map((job) => (
            <li
              key={job.id}
              className="flex items-center gap-2 rounded-xl bg-white/80 px-3 py-2 text-xs text-slate-700"
            >
              <UploadCloud className="h-4 w-4 shrink-0 text-indigo-500" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">
                  {job.entries.length === 1 ? job.entries[0].name : `${job.entries.length} items`}
                </span>
                <span className="text-slate-400">Upload to Cloud</span>
              </span>
              <button
                type="button"
                onClick={() => removeQueuedUploadJob(job.id)}
                aria-label="Remove queued upload"
                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-rose-600"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
          {queuedDownloads.map((job) => (
            <li
              key={job.id}
              className="flex items-center gap-2 rounded-xl bg-white/80 px-3 py-2 text-xs text-slate-700"
            >
              <FileDown className="h-4 w-4 shrink-0 text-emerald-500" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{job.entry.name}</span>
                <span className="text-slate-400">Save to {job.label}</span>
              </span>
              <button
                type="button"
                onClick={() => removeQueuedDownloadJob(job.id)}
                aria-label="Remove queued download"
                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-rose-600"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      </div>
    );
  };

  const renderRoots = () => (
    <>
      {renderQueued()}
      {roots.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-white/70 px-6 py-14 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-50">
            <HardDriveDownload className="h-8 w-8 text-indigo-500" />
          </div>
          <h2 className="mt-4 text-lg font-semibold text-slate-800">
            Nothing pinned offline yet
          </h2>
          <p className="mt-2 max-w-md text-sm leading-relaxed text-slate-500">
            In <span className="font-medium text-slate-700">My files</span> tap the pin icon
            on a file or folder to save a copy on this device. Pinned items stay here and
            open without internet.
          </p>
          <p className="mt-4 text-[11px] text-slate-400">
            Uploads and “Save to device” started while offline are queued and run
            automatically when the connection returns.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="divide-y divide-slate-100">
            {roots.map((entry) => (
              <div
                key={entry.id}
                className="flex items-center gap-3 px-4 py-3 transition hover:bg-slate-50/80"
              >
                <button
                  type="button"
                  onClick={() => void openEntry(entry)}
                  className="flex min-w-0 flex-1 items-center gap-3 rounded-lg text-left"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100/80">
                    {openingId === entry.id ? (
                      <Loader2 className="h-4 w-4 animate-spin text-indigo-500" />
                    ) : (
                      entryIcon(entry)
                    )}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-slate-800">
                      {entry.name}
                    </span>
                    <span className="mt-0.5 block text-xs text-slate-400">
                      {entry.kind === "FOLDER"
                        ? "Pinned folder · offline"
                        : `${formatBytes(entry.size)} · pinned file · offline`}
                    </span>
                  </span>
                </button>
                <div className="flex max-w-full shrink-0 flex-wrap items-center justify-end gap-0.5">
                  {entry.kind === "FILE" && entry.localUri && (
                    <button
                      type="button"
                      title="Share offline file"
                      aria-label={`Share ${entry.name}`}
                      onClick={() => void shareEntry(entry)}
                      className={iconBtn}
                    >
                      <Share2 className="h-4 w-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    title="Remove offline copy"
                    aria-label={`Remove offline copy of ${entry.name}`}
                    disabled={busyId === entry.id}
                    onClick={() => void unpin(entry)}
                    className={`${iconBtn} hover:bg-rose-50 hover:text-rose-600`}
                  >
                    {busyId === entry.id ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <PinOff className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );

  const renderFolder = () => (
    <>
      {children.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-white/70 px-6 py-14 text-center">
          <FolderOpen className="h-8 w-8 text-slate-300" />
          <h2 className="mt-3 text-base font-semibold text-slate-800">Empty pinned folder</h2>
          <p className="mt-1.5 text-sm text-slate-500">
            No files were pinned inside this folder.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="divide-y divide-slate-100">
            {children.map((entry) => (
              <div
                key={entry.id}
                className="flex items-center gap-3 px-4 py-3 transition hover:bg-slate-50/80"
              >
                <button
                  type="button"
                  onClick={() => void openEntry(entry)}
                  className="flex min-w-0 flex-1 items-center gap-3 rounded-lg text-left"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100/80">
                    {openingId === entry.id ? (
                      <Loader2 className="h-4 w-4 animate-spin text-indigo-500" />
                    ) : (
                      entryIcon(entry)
                    )}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-slate-800">
                      {entry.name}
                    </span>
                    <span className="mt-0.5 block text-xs text-slate-400">
                      {entry.kind === "FOLDER"
                        ? "Pinned folder"
                        : `${formatBytes(entry.size)} · offline`}
                    </span>
                  </span>
                </button>
                {entry.kind === "FILE" && entry.localUri && (
                  <button
                    type="button"
                    title="Share offline file"
                    aria-label={`Share ${entry.name}`}
                    onClick={() => void shareEntry(entry)}
                    className={iconBtn}
                  >
                    <Share2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );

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
        <nav aria-label="Offline breadcrumb" className="flex min-w-0 flex-1 items-center gap-0.5 text-sm">
          <button
            type="button"
            onClick={() => {
              setPath([]);
              setError(null);
            }}
            className={`flex shrink-0 items-center gap-1.5 rounded-lg px-2 py-1 transition ${
              path.length === 0
                ? "font-medium text-slate-800"
                : "text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            }`}
          >
            <HardDriveDownload className="h-3.5 w-3.5" />
            Offline
          </button>
          {path.map((crumb, index) => {
            const isLast = index === path.length - 1;
            return (
              <div key={crumb.id} className="flex min-w-0 items-center gap-0.5">
                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-300" />
                <button
                  type="button"
                  disabled={isLast}
                  onClick={() => setPath((prev) => prev.slice(0, index + 1))}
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
        <span
          className={`hidden items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium sm:inline-flex ${
            online ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"
          }`}
        >
          {online ? <CheckCircle2 className="h-3 w-3" /> : <CloudOff className="h-3 w-3" />}
          {online ? "Online" : "Offline"}
        </span>
        <button
          type="button"
          title="Refresh"
          aria-label="Refresh offline files"
          onClick={sync}
          className={iconBtn}
        >
          <RefreshCw className="h-4 w-4" />
        </button>
      </header>

      <section className="relative flex-1 overflow-y-auto">
        <div className="flex flex-col gap-3 px-4 pb-4 pt-5 sm:px-6">
          <div className="min-w-0">
            <h1 className="flex items-center gap-2 truncate text-lg font-semibold tracking-tight text-slate-900">
              <Pin className="h-4 w-4 shrink-0 text-indigo-500" />
              {title}
            </h1>
            <p className="mt-0.5 truncate text-xs text-slate-500">{subtitle}</p>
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

        {!available ? (
          <div className="mx-4 rounded-2xl border border-dashed border-slate-200 bg-white/60 px-6 py-14 text-center text-sm text-slate-500 sm:mx-6">
            Offline cache is available in the Android app.
          </div>
        ) : (
          <div className="px-4 pb-24 sm:px-6">
            {path.length === 0 ? renderRoots() : renderFolder()}
            {path.length > 0 && root && (
              <div className="mt-4 flex justify-end">
                <button
                  type="button"
                  onClick={() => void unpin(root)}
                  disabled={busyId === root.id}
                  className={`${btnPrimary} bg-rose-600 hover:bg-rose-500`}
                >
                  {busyId === root.id ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <PinOff className="h-4 w-4" />
                  )}
                  Remove offline copy
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      <Modal
        open={!!pdfTarget}
        title={`PDF · ${pdfTarget?.name ?? ""}`}
        onClose={() => setPdfTarget(null)}
        maxWidth="max-w-4xl"
      >
        {pdfTarget?.localUri && (
          <div className="space-y-3">
            <NativePdfPreview
              name={pdfTarget.name}
              cacheKey={localPdfCacheKey(`${pdfTarget.localUri}:${pdfTarget.size}`)}
              localUri={pdfTarget.localUri}
            />
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() =>
                  void localFiles.openFile(pdfTarget.localUri!, pdfTarget.mimeType)
                }
                className={btnSecondary}
              >
                <ExternalLink className="h-4 w-4" /> Open with app
              </button>
              <button
                type="button"
                onClick={() => void shareEntry(pdfTarget)}
                className={btnSecondary}
              >
                <Share2 className="h-4 w-4" /> Share
              </button>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
