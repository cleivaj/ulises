"use client";

import { Check, Clock, Copy, Link2, Loader2, Lock, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { FileEntryDTO, ShareLinkDTO } from "@ulises/shared";
import { apiFetch, getErrorMessage } from "@/lib/api";
import { formatDate } from "@/lib/format";
import {
  btnPrimary,
  btnSecondary,
  inputClass,
  labelClass,
} from "@/lib/styles";
import { Modal } from "./Modal";

const EXPIRY_OPTIONS: Array<{ label: string; hours: number | null }> = [
  { label: "1 day", hours: 24 },
  { label: "7 days", hours: 168 },
  { label: "30 days", hours: 720 },
  { label: "90 days", hours: 2160 },
  { label: "Never expires", hours: null },
];

function publicShareUrl(token: string): string {
  return `${window.location.origin}/share/?t=${encodeURIComponent(token)}`;
}

function shareStatus(share: ShareLinkDTO): "active" | "revoked" | "expired" {
  if (share.revokedAt) return "revoked";
  if (share.expiresAt && new Date(share.expiresAt).getTime() <= Date.now()) return "expired";
  return "active";
}

export function ShareModal({
  item,
  onClose,
}: {
  item: FileEntryDTO | null;
  onClose: () => void;
}) {
  const [shares, setShares] = useState<ShareLinkDTO[]>([]);
  const [loading, setLoading] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  const [expiry, setExpiry] = useState("168");
  const [password, setPassword] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ url: string; expiresAt: string | null } | null>(null);
  const [copied, setCopied] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  const loadShares = useCallback(async (entryId: string) => {
    const data = await apiFetch<ShareLinkDTO[]>(`/files/${entryId}/shares`);
    setShares(data);
  }, []);

  useEffect(() => {
    if (!item) {
      setShares([]);
      setErrorReset();
      return;
    }
    let cancelled = false;
    setLoading(true);
    setListError(null);
    setCreated(null);
    setCopied(false);
    setPassword("");
    setExpiry("168");
    setCreateError(null);
    loadShares(item.id)
      .catch((err) => {
        if (!cancelled) setListError(getErrorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [item, loadShares]);

  function setErrorReset() {
    setListError(null);
    setCreateError(null);
    setCreated(null);
    setCopied(false);
  }

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault();
    if (!item) return;
    setCreating(true);
    setCreateError(null);
    setCopied(false);
    try {
      const hours = expiry === "never" ? null : Number(expiry);
      const payload = await apiFetch<ShareLinkDTO>(`/files/${item.id}/shares`, {
        method: "POST",
        body: {
          expiresInHours: hours,
          ...(password ? { password } : {}),
        },
      });
      if (!payload.token) throw new Error("The server did not return a share token");
      setCreated({ url: publicShareUrl(payload.token), expiresAt: payload.expiresAt });
      setPassword("");
      await loadShares(item.id);
    } catch (err) {
      setCreateError(getErrorMessage(err));
    } finally {
      setCreating(false);
    }
  };

  const copyLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      window.prompt("Copy this link", url);
    }
  };

  const revoke = async (share: ShareLinkDTO) => {
    if (!item) return;
    setRevokingId(share.id);
    setListError(null);
    try {
      await apiFetch(`/files/${item.id}/shares/${share.id}`, { method: "DELETE" });
      await loadShares(item.id);
    } catch (err) {
      setListError(getErrorMessage(err));
    } finally {
      setRevokingId(null);
    }
  };

  return (
    <Modal
      open={!!item}
      title={`Share “${item?.name ?? ""}”`}
      onClose={onClose}
      maxWidth="max-w-xl"
    >
      <div className="max-h-[72vh] space-y-5 overflow-y-auto pr-1">
        <form onSubmit={handleCreate} className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
          <div className="flex items-center gap-2 text-sm font-medium text-slate-800">
            <Link2 className="h-4 w-4 text-indigo-500" />
            Create a public link
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">
            Anyone with the link can {item?.kind === "FOLDER" ? "browse and download files in this folder" : "download this file"}
            {password ? " after entering the password" : ""}. {item?.kind === "FOLDER" ? "Subfolders keep their structure." : ""}
          </p>

          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="share-expiry" className={labelClass}>
                Link expires
              </label>
              <select
                id="share-expiry"
                value={expiry}
                onChange={(event) => setExpiry(event.target.value)}
                disabled={creating}
                className={inputClass}
              >
                {EXPIRY_OPTIONS.map((option) => (
                  <option key={option.label} value={option.hours === null ? "never" : String(option.hours)}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="share-password" className={labelClass}>
                Password <span className="font-normal text-slate-400">(optional)</span>
              </label>
              <input
                id="share-password"
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                disabled={creating}
                placeholder="Min. 4 characters"
                minLength={4}
                maxLength={128}
                className={inputClass}
              />
            </div>
          </div>

          {createError && (
            <p role="alert" className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {createError}
            </p>
          )}

          <div className="mt-3 flex justify-end">
            <button type="submit" disabled={creating} className={btnPrimary}>
              {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />}
              Create link
            </button>
          </div>

          {created && (
            <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3">
              <p className="text-xs font-medium text-emerald-800">
                Link created. Copy it now — for security the full link is shown only once.
              </p>
              <div className="mt-2 flex items-center gap-2">
                <input
                  readOnly
                  value={created.url}
                  onFocus={(event) => event.currentTarget.select()}
                  aria-label="Share link"
                  className="min-w-0 flex-1 rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-700 outline-none"
                />
                <button
                  type="button"
                  onClick={() => void copyLink(created.url)}
                  className={`${btnSecondary} shrink-0 px-3 py-1.5`}
                >
                  {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
                  {copied ? "Copied" : "Copy"}
                </button>
              </div>
              <p className="mt-1.5 flex items-center gap-1 text-[11px] text-emerald-700">
                <Clock className="h-3 w-3" />
                {created.expiresAt ? `Expires on ${formatDate(created.expiresAt)}` : "Never expires"}
              </p>
            </div>
          )}
        </form>

        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Existing links
          </h3>

          {listError && (
            <p role="alert" className="mt-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {listError}
            </p>
          )}

          {loading ? (
            <div className="flex items-center gap-2 py-6 text-sm text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading links…
            </div>
          ) : shares.length === 0 ? (
            <p className="mt-2 rounded-xl border border-dashed border-slate-200 px-3 py-6 text-center text-sm text-slate-400">
              No share links for this item yet.
            </p>
          ) : (
            <ul className="mt-2 space-y-2">
              {shares.map((share) => {
                const status = shareStatus(share);
                return (
                  <li
                    key={share.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${
                            status === "active"
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-slate-100 text-slate-500"
                          }`}
                        >
                          {status === "active" ? "Active" : status === "revoked" ? "Revoked" : "Expired"}
                        </span>
                        {share.protected && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-indigo-50 px-1.5 py-0.5 text-[11px] font-medium text-indigo-700">
                            <Lock className="h-3 w-3" /> Password
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                          <Clock className="h-3 w-3" />
                          {share.expiresAt ? `Expires ${formatDate(share.expiresAt)}` : "Never expires"}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-400">
                        Created {formatDate(share.createdAt)} · {share.accessCount}{" "}
                        {share.accessCount === 1 ? "access" : "accesses"}
                        {share.lastAccessedAt ? ` · last ${formatDate(share.lastAccessedAt)}` : ""}
                      </p>
                    </div>
                    {status === "active" && (
                      <button
                        type="button"
                        onClick={() => void revoke(share)}
                        disabled={revokingId === share.id}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-rose-600 transition hover:bg-rose-50 disabled:opacity-50"
                      >
                        {revokingId === share.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                        Revoke
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </Modal>
  );
}
