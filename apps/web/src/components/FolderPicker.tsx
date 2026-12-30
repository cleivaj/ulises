"use client";

import { ChevronRight, Folder, Home, Loader2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { BreadcrumbDTO, FolderListingDTO } from "@ulises/shared";
import { apiFetch, getErrorMessage } from "@/lib/api";
import { Modal } from "./Modal";
import { btnPrimary, btnSecondary } from "@/lib/styles";

export function FolderPicker({
  open,
  title,
  excludeId,
  onClose,
  onSelect,
}: {
  open: boolean;
  title: string;
  excludeId?: string;
  onClose: () => void;
  onSelect: (parentId: string | null) => Promise<void>;
}) {
  const [folderId, setFolderId] = useState<string | null>(null);
  const [folders, setFolders] = useState<FolderListingDTO["items"]>([]);
  const [breadcrumbs, setBreadcrumbs] = useState<BreadcrumbDTO[]>([
    { id: null, name: "My files" },
  ]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    async (id: string | null) => {
      setLoading(true);
      setError(null);
      try {
        const data = await apiFetch<FolderListingDTO>(
          `/files${id ? `?parentId=${encodeURIComponent(id)}` : ""}`,
        );
        setFolderId(id);
        setBreadcrumbs(data.breadcrumbs);
        setFolders(
          data.items.filter(
            (item) =>
              item.kind === "FOLDER" &&
              item.id !== excludeId &&
              item.accessRole !== "VIEWER",
          ),
        );
      } catch (err) {
        setError(getErrorMessage(err));
      } finally {
        setLoading(false);
      }
    },
    [excludeId],
  );

  useEffect(() => {
    if (!open) return;
    setBusy(false);
    setError(null);
    void load(null);
  }, [open, load]);

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      await onSelect(folderId);
    } catch (err) {
      setError(getErrorMessage(err));
      setBusy(false);
    }
  };

  const destination = breadcrumbs[breadcrumbs.length - 1]?.name ?? "My files";

  return (
    <Modal open={open} title={title} onClose={onClose} maxWidth="max-w-lg">
      <div className="flex items-center gap-1 overflow-x-auto pb-1 text-sm">
        {breadcrumbs.map((crumb, index) => {
          const isLast = index === breadcrumbs.length - 1;
          return (
            <div key={crumb.id ?? "root"} className="flex shrink-0 items-center gap-1">
              {index > 0 && <ChevronRight className="h-3.5 w-3.5 text-slate-300" />}
              <button
                type="button"
                onClick={() => !isLast && void load(crumb.id)}
                disabled={isLast || busy}
                className={`flex items-center gap-1.5 rounded-lg px-2 py-1 transition ${
                  isLast
                    ? "font-medium text-slate-800"
                    : "text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                }`}
              >
                {crumb.id === null && <Home className="h-3.5 w-3.5" />}
                {crumb.name}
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
        ) : folders.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-1 text-sm text-slate-400">
            <Folder className="h-6 w-6 text-slate-300" />
            No subfolders here
          </div>
        ) : (
          <ul className="space-y-0.5">
            {folders.map((folder) => (
              <li key={folder.id}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void load(folder.id)}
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

      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="min-w-0 truncate text-xs text-slate-500">
          Destination: <span className="font-medium text-slate-700">{destination}</span>
        </p>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={busy} className={btnSecondary}>
            Cancel
          </button>
          <button type="button" onClick={() => void confirm()} disabled={busy || loading} className={btnPrimary}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            Move here
          </button>
        </div>
      </div>
    </Modal>
  );
}
