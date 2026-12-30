"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Share2, Users } from "lucide-react";
import type {
  FileEntryDTO,
  FolderShareDTO,
  FolderShareRole,
  WorkspaceMemberDTO,
} from "@ulises/shared";
import { apiFetch, getErrorMessage } from "@/lib/api";
import { initials } from "@/lib/format";
import { btnSecondary } from "@/lib/styles";
import { useAuth } from "./AuthProvider";
import { Modal } from "./Modal";

export function FolderShareModal({
  folder,
  onClose,
}: {
  folder: FileEntryDTO | null;
  onClose: () => void;
}) {
  const { user, activeWorkspace } = useAuth();
  const [members, setMembers] = useState<WorkspaceMemberDTO[]>([]);
  const [shares, setShares] = useState<FolderShareDTO[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!folder || !activeWorkspace) return;
    setLoading(true);
    setError(null);
    try {
      const [memberList, shareList] = await Promise.all([
        apiFetch<WorkspaceMemberDTO[]>(
          `/workspaces/${activeWorkspace.id}/members`,
        ),
        apiFetch<FolderShareDTO[]>(`/files/${folder.id}/folder-shares`),
      ]);
      setMembers(memberList);
      setShares(shareList);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [folder, activeWorkspace]);

  useEffect(() => {
    if (!folder) {
      setMembers([]);
      setShares([]);
      setError(null);
      setBusyUserId(null);
      return;
    }
    void load();
  }, [folder, load]);

  const setAccess = async (member: WorkspaceMemberDTO, value: "" | FolderShareRole) => {
    if (!folder) return;
    setBusyUserId(member.userId);
    setError(null);
    try {
      if (!value) {
        await apiFetch(`/files/${folder.id}/folder-shares/${member.userId}`, {
          method: "DELETE",
        });
        setShares((prev) => prev.filter((share) => share.userId !== member.userId));
      } else {
        const saved = await apiFetch<FolderShareDTO>(
          `/files/${folder.id}/folder-shares`,
          { method: "POST", body: { userId: member.userId, role: value } },
        );
        setShares((prev) => [
          ...prev.filter((share) => share.userId !== member.userId),
          saved,
        ]);
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusyUserId(null);
    }
  };

  const others = members.filter((member) => member.userId !== user?.id);
  const sharedCount = shares.length;

  return (
    <Modal
      open={!!folder}
      title={`Share “${folder?.name ?? ""}” with workspace`}
      onClose={onClose}
      maxWidth="max-w-lg"
    >
      <p className="text-xs leading-relaxed text-slate-500">
        Choose which workspace members can see this folder and its contents.
        Owners have full control; editors can upload, rename and delete items;
        viewers can only preview and download. Workspace admins don&apos;t get
        access automatically.
      </p>

      {error && (
        <p
          role="alert"
          className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700"
        >
          {error}
        </p>
      )}

      <div className="mt-3 flex items-center gap-2 rounded-xl bg-indigo-50 px-3 py-2 text-xs text-indigo-700">
        <Users className="h-4 w-4 shrink-0" />
        {sharedCount === 0
          ? "Private folder — only you can see it."
          : `Shared with ${sharedCount} ${sharedCount === 1 ? "member" : "members"}.`}
      </div>

      {loading ? (
        <div className="flex items-center gap-2 py-10 text-sm text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading workspace members…
        </div>
      ) : others.length === 0 ? (
        <p className="mt-4 rounded-xl border border-dashed border-slate-200 px-4 py-6 text-center text-sm text-slate-500">
          There are no other members in this workspace yet. Invite people first
          from the Members panel.
        </p>
      ) : (
        <ul className="mt-3 max-h-72 space-y-1.5 overflow-y-auto pr-2">
          {others.map((member) => {
            const shared = shares.find((item) => item.userId === member.userId);
            const busy = busyUserId === member.userId;
            return (
              <li
                key={member.userId}
                className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2.5"
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-sky-500 text-xs font-semibold text-white">
                  {initials(member.name)}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-800">
                    {member.name}
                  </p>
                  <p className="truncate text-xs text-slate-400">{member.email}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {busy && <Loader2 className="h-4 w-4 animate-spin text-indigo-500" />}
                  <select
                    aria-label={`Access for ${member.name}`}
                    value={shared?.role ?? ""}
                    disabled={busy}
                    onChange={(event) =>
                      void setAccess(
                        member,
                        event.target.value as "" | FolderShareRole,
                      )
                    }
                    className={`rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-medium outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 disabled:opacity-50 ${
                      shared?.role === "EDITOR"
                        ? "text-indigo-700"
                        : shared?.role === "VIEWER"
                          ? "text-emerald-700"
                          : "text-slate-500"
                    }`}
                  >
                    <option value="">No access</option>
                    <option value="VIEWER">Viewer</option>
                    <option value="EDITOR">Editor</option>
                  </select>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="flex min-w-0 items-center gap-1.5 text-[11px] text-slate-400">
          <Share2 className="h-3.5 w-3.5 shrink-0" />
          Changes are saved immediately.
        </p>
        <button type="button" onClick={onClose} className={btnSecondary}>
          Close
        </button>
      </div>
    </Modal>
  );
}
