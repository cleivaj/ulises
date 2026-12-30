"use client";

import { Check, Copy, Loader2, Mail, Shield, Trash2, UserPlus, Users } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  MAX_QUOTA_BYTES,
  MIN_QUOTA_BYTES,
  WORKSPACE_ROLES,
  canAssignRole,
  canChangeQuota,
  canChangeRole,
  canManageMembers,
  canManageWorkspace,
  canRemoveMember,
  type UpdateWorkspaceInputDTO,
  type WorkspaceDTO,
  type WorkspaceInvitationDTO,
  type WorkspaceMemberDTO,
  type WorkspaceRole,
} from "@ulises/shared";
import { apiFetch, getErrorMessage } from "@/lib/api";
import { formatBytes, formatDate, initials } from "@/lib/format";
import { publicAppLink } from "@/lib/links";
import {
  btnPrimary,
  btnSecondary,
  inputClass,
  labelClass,
} from "@/lib/styles";
import { useAuth } from "./AuthProvider";
import { Modal } from "./Modal";

const GIB = 1024 * 1024 * 1024;

function roleBadgeClass(role: WorkspaceRole): string {
  if (role === "OWNER") return "bg-amber-50 text-amber-700";
  if (role === "ADMIN") return "bg-indigo-50 text-indigo-700";
  return "bg-slate-100 text-slate-600";
}

export function MembersModal({
  open,
  onClose,
  onChanged,
}: {
  open: boolean;
  onClose: () => void;
  onChanged?: () => void;
}) {
  const { user, activeWorkspace, refreshWorkspaces } = useAuth();

  const [members, setMembers] = useState<WorkspaceMemberDTO[]>([]);
  const [invitations, setInvitations] = useState<WorkspaceInvitationDTO[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  const [nameInput, setNameInput] = useState("");
  const [quotaInput, setQuotaInput] = useState("");
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [settingsNotice, setSettingsNotice] = useState<string | null>(null);

  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<WorkspaceRole>("MEMBER");
  const [inviting, setInviting] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [createdInvite, setCreatedInvite] = useState<{ url: string; email: string } | null>(null);
  const [inviteCopied, setInviteCopied] = useState(false);
  const [revokingInviteId, setRevokingInviteId] = useState<string | null>(null);

  const workspace = activeWorkspace;
  const role: WorkspaceRole = workspace?.role ?? "MEMBER";
  const canManage = canManageMembers(role);

  const load = useCallback(async () => {
    if (!activeWorkspace) return;
    setLoading(true);
    setLoadError(null);
    try {
      const [memberList, invitationList] = await Promise.all([
        apiFetch<WorkspaceMemberDTO[]>(`/workspaces/${activeWorkspace.id}/members`),
        canManageMembers(activeWorkspace.role)
          ? apiFetch<WorkspaceInvitationDTO[]>(
              `/workspaces/${activeWorkspace.id}/invitations`,
            ).catch(() => [])
          : Promise.resolve([]),
      ]);
      setMembers(memberList);
      setInvitations(invitationList);
    } catch (err) {
      setLoadError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [activeWorkspace]);

  useEffect(() => {
    if (!open || !activeWorkspace) return;
    setActionError(null);
    setSettingsError(null);
    setSettingsNotice(null);
    setInviteError(null);
    setCreatedInvite(null);
    void load();
    // Só recarrega quando o modal abre ou muda o workspace ativo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, activeWorkspace?.id]);

  useEffect(() => {
    if (!open || !activeWorkspace) return;
    setNameInput(activeWorkspace.name);
    const quotaGb = activeWorkspace.quotaBytes / GIB;
    setQuotaInput(String(Math.round(quotaGb * 100) / 100));
    setSettingsError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, activeWorkspace?.id, activeWorkspace?.name, activeWorkspace?.quotaBytes]);

  const saveSettings = async (event: FormEvent) => {
    event.preventDefault();
    if (!workspace) return;
    setSettingsError(null);
    setSettingsNotice(null);

    const body: UpdateWorkspaceInputDTO = {};
    const trimmedName = nameInput.trim();
    if (canManageWorkspace(role) && trimmedName !== workspace.name) {
      if (!trimmedName) {
        setSettingsError("Workspace name cannot be empty.");
        return;
      }
      body.name = trimmedName;
    }
    if (canChangeQuota(role)) {
      const quotaGb = Number(quotaInput.replace(",", "."));
      if (!Number.isFinite(quotaGb) || quotaGb <= 0) {
        setSettingsError("Enter a valid quota in GiB.");
        return;
      }
      const quotaBytes = Math.round(quotaGb * GIB);
      if (quotaBytes < MIN_QUOTA_BYTES || quotaBytes > MAX_QUOTA_BYTES) {
        setSettingsError(
          `Quota must be between ${formatBytes(MIN_QUOTA_BYTES)} and ${formatBytes(MAX_QUOTA_BYTES)}.`,
        );
        return;
      }
      if (quotaBytes !== workspace.quotaBytes) body.quotaBytes = quotaBytes;
    }

    if (body.name === undefined && body.quotaBytes === undefined) {
      setSettingsNotice("Nothing to save.");
      return;
    }

    setSavingSettings(true);
    try {
      await apiFetch<WorkspaceDTO>(`/workspaces/${workspace.id}`, {
        method: "PATCH",
        body,
      });
      await refreshWorkspaces();
      onChanged?.();
      setSettingsNotice("Workspace settings saved.");
    } catch (err) {
      setSettingsError(getErrorMessage(err));
    } finally {
      setSavingSettings(false);
    }
  };

  const changeRole = async (member: WorkspaceMemberDTO, nextRole: WorkspaceRole) => {
    if (!workspace || nextRole === member.role) return;
    setBusyUserId(member.userId);
    setActionError(null);
    try {
      const updated = await apiFetch<WorkspaceMemberDTO>(
        `/workspaces/${workspace.id}/members/${member.userId}`,
        { method: "PATCH", body: { role: nextRole } },
      );
      setMembers((prev) => prev.map((m) => (m.userId === updated.userId ? updated : m)));
      await refreshWorkspaces();
      onChanged?.();
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setBusyUserId(null);
    }
  };

  const removeMember = async (member: WorkspaceMemberDTO) => {
    if (!workspace) return;
    const label = member.userId === user?.id ? "yourself" : member.name;
    if (!window.confirm(`Remove ${label} from “${workspace.name}”? Their files stay in the workspace.`)) {
      return;
    }
    setBusyUserId(member.userId);
    setActionError(null);
    try {
      await apiFetch(`/workspaces/${workspace.id}/members/${member.userId}`, {
        method: "DELETE",
      });
      setMembers((prev) => prev.filter((m) => m.userId !== member.userId));
      await refreshWorkspaces();
      onChanged?.();
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setBusyUserId(null);
    }
  };

  const submitInvite = async (event: FormEvent) => {
    event.preventDefault();
    if (!workspace) return;
    const email = inviteEmail.trim();
    if (!email) return;
    setInviting(true);
    setInviteError(null);
    setInviteCopied(false);
    try {
      const payload = await apiFetch<WorkspaceInvitationDTO>(
        `/workspaces/${workspace.id}/invitations`,
        { method: "POST", body: { email, role: inviteRole } },
      );
      const url = payload.token
        ? publicAppLink(payload.url, `/invite/?token=${encodeURIComponent(payload.token)}`)
        : "";
      setCreatedInvite({ url, email: payload.email });
      setInviteEmail("");
      const list = await apiFetch<WorkspaceInvitationDTO[]>(
        `/workspaces/${workspace.id}/invitations`,
      );
      setInvitations(list);
    } catch (err) {
      setInviteError(getErrorMessage(err));
    } finally {
      setInviting(false);
    }
  };

  const copyInvite = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setInviteCopied(true);
      window.setTimeout(() => setInviteCopied(false), 2500);
    } catch {
      window.prompt("Copy this invite link", url);
    }
  };

  const revokeInvitation = async (invitation: WorkspaceInvitationDTO) => {
    if (!workspace) return;
    setRevokingInviteId(invitation.id);
    setInviteError(null);
    try {
      await apiFetch(`/workspaces/${workspace.id}/invitations/${invitation.id}`, {
        method: "DELETE",
      });
      setInvitations((prev) =>
        prev.filter((i) => i.id !== invitation.id || i.status !== "PENDING"),
      );
      const list = await apiFetch<WorkspaceInvitationDTO[]>(
        `/workspaces/${workspace.id}/invitations`,
      );
      setInvitations(list);
    } catch (err) {
      setInviteError(getErrorMessage(err));
    } finally {
      setRevokingInviteId(null);
    }
  };

  const assignableInviteRoles = WORKSPACE_ROLES.filter((r) => canAssignRole(role, r));

  return (
    <Modal
      open={open && !!workspace}
      title={`Workspace · ${workspace?.name ?? ""}`}
      onClose={onClose}
      maxWidth="max-w-2xl"
    >
      <div className="max-h-[72vh] space-y-6 overflow-y-auto pr-4">
        {loadError && (
          <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
            {loadError}
          </p>
        )}

        {/* ---------- Settings ---------- */}
        <section>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Settings
          </h3>
          <form onSubmit={saveSettings} className="mt-3 space-y-3" noValidate>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="ws-name" className={labelClass}>
                  Workspace name
                </label>
                <input
                  id="ws-name"
                  type="text"
                  value={nameInput}
                  onChange={(event) => setNameInput(event.target.value)}
                  disabled={!canManageWorkspace(role) || savingSettings}
                  maxLength={80}
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="ws-quota" className={labelClass}>
                  Storage quota{" "}
                  {canChangeQuota(role) ? (
                    <span className="font-normal text-slate-400">(GiB)</span>
                  ) : (
                    <span className="font-normal text-slate-400">(owner only)</span>
                  )}
                </label>
                <input
                  id="ws-quota"
                  type="number"
                  min={0.1}
                  max={MAX_QUOTA_BYTES / GIB}
                  step="any"
                  value={quotaInput}
                  onChange={(event) => setQuotaInput(event.target.value)}
                  disabled={!canChangeQuota(role) || savingSettings}
                  className={inputClass}
                />
              </div>
            </div>

            <p className="text-xs text-slate-400">
              {workspace && (
                <>
                  Current quota: {formatBytes(workspace.quotaBytes)} · 1 GiB = 1024 MiB.
                  Files in the trash still count towards the quota until permanently deleted.
                </>
              )}
            </p>

            {settingsError && (
              <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
                {settingsError}
              </p>
            )}
            {settingsNotice && (
              <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-700">
                {settingsNotice}
              </p>
            )}

            {canManageWorkspace(role) && (
              <div className="flex justify-end">
                <button type="submit" disabled={savingSettings} className={btnPrimary}>
                  {savingSettings && <Loader2 className="h-4 w-4 animate-spin" />}
                  Save changes
                </button>
              </div>
            )}
          </form>
        </section>

        {/* ---------- Members ---------- */}
        <section>
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <Users className="h-3.5 w-3.5" /> Members
            </h3>
            <span className="text-xs text-slate-400">
              {members.length} {members.length === 1 ? "member" : "members"}
            </span>
          </div>

          {actionError && (
            <p role="alert" className="mt-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
              {actionError}
            </p>
          )}

          {loading ? (
            <div className="flex items-center gap-2 py-6 text-sm text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading members…
            </div>
          ) : (
            <ul className="mt-2 divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
              {members.map((member) => {
                const isSelf = member.userId === user?.id;
                const roleOptions = WORKSPACE_ROLES.filter(
                  (r) => r === member.role || canChangeRole(role, member.role, r),
                );
                const canRemove = canRemoveMember(role, member.role);
                const busy = busyUserId === member.userId;
                return (
                  <li key={member.userId} className="flex flex-wrap items-center gap-3 px-3.5 py-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-sky-500 text-xs font-semibold text-white">
                      {initials(member.name)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-1.5 truncate text-sm font-medium text-slate-800">
                        <span className="truncate">{member.name}</span>
                        {isSelf && (
                          <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                            you
                          </span>
                        )}
                      </p>
                      <p className="truncate text-xs text-slate-400">{member.email}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {roleOptions.length > 1 ? (
                        <select
                          aria-label={`Role for ${member.name}`}
                          value={member.role}
                          onChange={(event) =>
                            void changeRole(member, event.target.value as WorkspaceRole)
                          }
                          disabled={busy}
                          className={`rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-medium outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 disabled:opacity-50 ${roleBadgeClass(member.role)}`}
                        >
                          {roleOptions.map((option) => (
                            <option key={option} value={option}>
                              {option.charAt(0) + option.slice(1).toLowerCase()}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span
                          className={`rounded-lg px-2 py-1.5 text-xs font-medium ${roleBadgeClass(member.role)}`}
                        >
                          {member.role === "OWNER"
                            ? "Owner"
                            : member.role === "ADMIN"
                              ? "Admin"
                              : "Member"}
                        </span>
                      )}
                      {canRemove && (
                        <button
                          type="button"
                          onClick={() => void removeMember(member)}
                          disabled={busy}
                          title={`Remove ${member.name}`}
                          aria-label={`Remove ${member.name}`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                        >
                          {busy ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Trash2 className="h-4 w-4" />
                          )}
                        </button>
                      )}
                      {!canRemove && <span className="w-0 sm:w-8" aria-hidden="true" />}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
            <Shield className="mr-1 inline h-3 w-3" />
            Owners manage members, roles and quotas. Admins manage members (except owners) and
            workspace settings. Files and folders are private to their creator until shared with
            specific workspace members from the folder’s “Share with workspace” action.
          </p>
        </section>

        {/* ---------- Invitations ---------- */}
        {canManage && (
          <section>
            <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <Mail className="h-3.5 w-3.5" /> Invite people
            </h3>

            <form onSubmit={submitInvite} className="mt-2 space-y-3">
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="email"
                  required
                  aria-label="Email to invite"
                  placeholder="teammate@example.com"
                  value={inviteEmail}
                  onChange={(event) => setInviteEmail(event.target.value)}
                  disabled={inviting}
                  className={`${inputClass} min-w-0 flex-1`}
                />
                <select
                  aria-label="Role for the invitation"
                  value={inviteRole}
                  onChange={(event) => setInviteRole(event.target.value as WorkspaceRole)}
                  disabled={inviting}
                  className={`${inputClass} sm:w-36`}
                >
                  {assignableInviteRoles.map((r) => (
                    <option key={r} value={r}>
                      {r.charAt(0) + r.slice(1).toLowerCase()}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  disabled={inviting || !inviteEmail.trim()}
                  className={`${btnPrimary} shrink-0`}
                >
                  {inviting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <UserPlus className="h-4 w-4" />
                  )}
                  Create invite link
                </button>
              </div>
            </form>

            {inviteError && (
              <p role="alert" className="mt-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
                {inviteError}
              </p>
            )}

            {createdInvite && (
              <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                <p className="text-xs font-medium text-emerald-800">
                  Invite for {createdInvite.email} created. Send them this link — it isn&apos;t shown
                  again.
                </p>
                <div className="mt-2 flex items-center gap-2">
                  <input
                    readOnly
                    value={createdInvite.url}
                    onFocus={(event) => event.currentTarget.select()}
                    aria-label="Invitation link"
                    className="min-w-0 flex-1 rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-700 outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void copyInvite(createdInvite.url)}
                    className={`${btnSecondary} shrink-0 px-3 py-1.5`}
                  >
                    {inviteCopied ? (
                      <Check className="h-4 w-4 text-emerald-600" />
                    ) : (
                      <Copy className="h-4 w-4" />
                    )}
                    {inviteCopied ? "Copied" : "Copy"}
                  </button>
                </div>
              </div>
            )}

            {invitations.length > 0 && (
              <ul className="mt-3 space-y-2">
                {invitations.map((invitation) => (
                  <li
                    key={invitation.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-800">{invitation.email}</p>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        {invitation.role === "OWNER"
                          ? "Owner"
                          : invitation.role === "ADMIN"
                            ? "Admin"
                            : "Member"}{" "}
                        · expires {formatDate(invitation.expiresAt)} ·{" "}
                        <span
                          className={
                            invitation.status === "PENDING"
                              ? "text-emerald-600"
                              : "text-slate-400"
                          }
                        >
                          {invitation.status.toLowerCase()}
                        </span>
                      </p>
                    </div>
                    {invitation.status === "PENDING" && (
                      <button
                        type="button"
                        onClick={() => void revokeInvitation(invitation)}
                        disabled={revokingInviteId === invitation.id}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-rose-600 transition hover:bg-rose-50 disabled:opacity-50"
                      >
                        {revokingInviteId === invitation.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                        Revoke
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}

            <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
              No email is sent in Phase 1 — share the generated link. The invitee must sign in (or
              create an account) with the invited email address.
            </p>
          </section>
        )}
      </div>
    </Modal>
  );
}
