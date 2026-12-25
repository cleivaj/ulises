"use client";

import { History, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import type { FileEntryDTO, FileVersionDTO } from "@ulises/shared";
import { apiFetch, getErrorMessage } from "@/lib/api";
import { formatBytes, formatDate } from "@/lib/format";
import { Modal } from "./Modal";

export function VersionsModal({
  file,
  onClose,
}: {
  file: FileEntryDTO | null;
  onClose: () => void;
}) {
  const [versions, setVersions] = useState<FileVersionDTO[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!file) {
      setVersions(null);
      setError(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    setVersions(null);
    apiFetch<FileVersionDTO[]>(`/files/${file.id}/versions`)
      .then((data) => {
        if (!cancelled) setVersions(data);
      })
      .catch((err) => {
        if (!cancelled) setError(getErrorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [file]);

  return (
    <Modal open={!!file} title={`Versions · ${file?.name ?? ""}`} onClose={onClose} maxWidth="max-w-lg">
      {loading ? (
        <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading versions…
        </div>
      ) : error ? (
        <p className="py-6 text-center text-sm text-rose-600">{error}</p>
      ) : !versions || versions.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-10 text-sm text-slate-400">
          <History className="h-6 w-6 text-slate-300" />
          No versions recorded yet
        </div>
      ) : (
        <ul className="max-h-80 space-y-2 overflow-y-auto pr-1">
          {versions.map((version, index) => (
            <li
              key={version.id}
              className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="rounded-md bg-indigo-50 px-1.5 py-0.5 text-xs font-semibold text-indigo-700">
                    v{version.version}
                  </span>
                  {index === 0 && (
                    <span className="rounded-md bg-emerald-50 px-1.5 py-0.5 text-[11px] font-medium text-emerald-700">
                      Current
                    </span>
                  )}
                  <span className="truncate text-xs text-slate-500">{formatDate(version.createdAt)}</span>
                </div>
                {version.sha256 && (
                  <p className="mt-1 truncate font-mono text-[11px] text-slate-400" title={version.sha256}>
                    sha256:{version.sha256.slice(0, 16)}…
                  </p>
                )}
              </div>
              <div className="shrink-0 text-right text-xs text-slate-500">
                <p className="font-medium text-slate-700">{formatBytes(version.size)}</p>
                <p className="text-slate-400">{version.mimeType}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-4 text-xs leading-relaxed text-slate-400">
        Every upload of an existing file keeps the previous content as a version. Downloads and
        previews always serve the current version.
      </p>
    </Modal>
  );
}
