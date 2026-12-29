"use client";

import {
  Activity,
  Check,
  Clock,
  Copy,
  Download,
  Link2,
  Loader2,
  Lock,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import type {
  FileEntryDTO,
  ShareAccessAction,
  ShareAccessEventDTO,
  ShareLinkDTO,
} from "@ulises/shared";
import { apiFetch, getErrorMessage } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { publicAppLink } from "@/lib/links";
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

const ACTION_LABELS: Record<ShareAccessAction, { label: string; className: string }> = {
  UNLOCK: { label: "Unlocked", className: "bg-emerald-50 text-emerald-700" },
  UNLOCK_FAILED: { label: "Failed unlock", className: "bg-rose-50 text-rose-700" },
  VIEW: { label: "Viewed", className: "bg-slate-100 text-slate-600" },
  DOWNLOAD: { label: "Downloaded", className: "bg-indigo-50 text-indigo-700" },
  ZIP: { label: "ZIP download", className: "bg-indigo-50 text-indigo-700" },
};

function publicShareUrl(token: string, serverUrl?: string): string {
  return publicAppLink(serverUrl, `/share/?t=${encodeURIComponent(token)}`);
}

function shareStatus(share: ShareLinkDTO): "active" | "revoked" | "expired" {
  if (share.revokedAt) return "revoked";
  if (share.expiresAt && new Date(share.expiresAt).getTime() <= Date.now()) return "expired";
  return "active";
}

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(undefined, {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(date);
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
  const [allowDownload, setAllowDownload] = useState(true);
  const [maxDownloads, setMaxDownloads] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ url: string; expiresAt: string | null } | null>(null);
  const [copied, setCopied] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  const [eventsShareId, setEventsShareId] = useState<string | null>(null);
  const [events, setEvents] = useState<ShareAccessEventDTO[]>([]);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [eventsError, setEventsError] = useState<string | null>(null);

  const isFile = item?.kind === "FILE";
  const effectiveAllowDownload = isFile ? true : allowDownload;

  const loadShares = useCallback(async (entryId: string) => {
    const data = await apiFetch<ShareLinkDTO[]>(`/files/${entryId}/shares`);
    setShares(data);
  }, []);

  useEffect(() => {
    if (!item) {
      setShares([]);
      setListError(null);
      setCreateError(null);
      setCreated(null);
      setCopied(false);
      setEventsShareId(null);
      setEvents([]);
      setEventsError(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setListError(null);
    setCreated(null);
    setCopied(false);
    setPassword("");
    setExpiry("168");
    setAllowDownload(true);
    setMaxDownloads("");
    setCreateError(null);
    setEventsShareId(null);
    setEvents([]);
    setEventsError(null);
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

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault();
    if (!item) return;
    setCreateError(null);
    setCopied(false);

    const trimmedLimit = maxDownloads.trim();
    let limit: number | null = null;
    if (effectiveAllowDownload && trimmedLimit) {
      const parsed = Number(trimmedLimit);
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 1_000_000) {
        setCreateError("Download limit must be a whole number between 1 and 1 000 000.");
        return;
      }
      limit = parsed;
    }

    setCreating(true);
    try {
      const hours = expiry === "never" ? null : Number(expiry);
      const payload = await apiFetch<ShareLinkDTO>(`/files/${item.id}/shares`, {
        method: "POST",
        body: {
          expiresInHours: hours,
          ...(password ? { password } : {}),
          allowDownload: effectiveAllowDownload,
          maxDownloads: limit,
        },
      });
      if (!payload.token) throw new Error("The server did not return a share token");
      setCreated({
        url: publicShareUrl(payload.token, payload.url),
        expiresAt: payload.expiresAt,
      });
      setPassword("");
      setMaxDownloads("");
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
      if (eventsShareId === share.id) {
        setEventsShareId(null);
        setEvents([]);
      }
      await loadShares(item.id);
    } catch (err) {
      setListError(getErrorMessage(err));
    } finally {
      setRevokingId(null);
    }
  };

  const toggleEvents = async (share: ShareLinkDTO) => {
    if (!item) return;
    if (eventsShareId === share.id) {
      setEventsShareId(null);
      setEvents([]);
      setEventsError(null);
      return;
    }
    setEventsShareId(share.id);
    setEvents([]);
    setEventsError(null);
    setEventsLoading(true);
    try {
      const data = await apiFetch<ShareAccessEventDTO[]>(
        `/files/${item.id}/shares/${share.id}/events?limit=25`,
      );
      setEvents(data);
    } catch (err) {
      setEventsError(getErrorMessage(err));
    } finally {
      setEventsLoading(false);
    }
  };

  return (
    <Modal
      open={!!item}
      title={`Share “${item?.name ?? ""}”`}
      onClose={onClose}
      maxWidth="max-w-xl"
    >
      <div className="max-h-[72vh] space-y-5 overflow-y-auto pr-4">
        <form onSubmit={handleCreate} className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
          <div className="flex items-center gap-2 text-sm font-medium text-slate-800">
            <Link2 className="h-4 w-4 text-indigo-500" />
            Create a public link
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">
            Anyone with the link can {isFile ? "download this file" : "browse this folder"}
            {password ? " after entering the password" : ""}.
            {!isFile && !allowDownload ? " Downloads are disabled, so visitors can only browse." : ""}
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

          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label
              htmlFor="share-allow-download"
              className={`flex items-start gap-2.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 ${
                isFile ? "opacity-70" : "cursor-pointer"
              }`}
            >
              <input
                id="share-allow-download"
                type="checkbox"
                checked={effectiveAllowDownload}
                onChange={(event) => {
                  setAllowDownload(event.target.checked);
                  if (!event.target.checked) setMaxDownloads("");
                }}
                disabled={creating || isFile}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-indigo-600"
              />
              <span className="min-w-0">
                <span className="flex items-center gap-1 text-sm font-medium text-slate-700">
                  <Download className="h-3.5 w-3.5 text-slate-400" /> Allow downloads
                </span>
                <span className="mt-0.5 block text-[11px] leading-snug text-slate-400">
                  {isFile
                    ? "File links are always downloadable."
                    : "Uncheck for a view-only folder link (no downloads or ZIP)."}
                </span>
              </span>
            </label>

            <div>
              <label htmlFor="share-max-downloads" className={labelClass}>
                Download limit{" "}
                <span className="font-normal text-slate-400">(optional)</span>
              </label>
              <input
                id="share-max-downloads"
                type="number"
                min={1}
                step={1}
                inputMode="numeric"
                placeholder="Unlimited"
                value={maxDownloads}
                onChange={(event) => setMaxDownloads(event.target.value)}
                disabled={creating || !effectiveAllowDownload}
                className={inputClass}
              />
              <p className="mt-1 text-[11px] text-slate-400">
                A ZIP download counts as one download.
              </p>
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
                const eventsOpen = eventsShareId === share.id;
                return (
                  <li
                    key={share.id}
                    className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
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
                          {!share.allowDownload && (
                            <span className="rounded-md bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-700">
                              View only
                            </span>
                          )}
                          {share.allowDownload && share.maxDownloads !== null && (
                            <span
                              className={`rounded-md px-1.5 py-0.5 text-[11px] font-medium ${
                                share.downloadCount >= share.maxDownloads
                                  ? "bg-rose-50 text-rose-700"
                                  : "bg-sky-50 text-sky-700"
                              }`}
                            >
                              {share.downloadCount} / {share.maxDownloads} downloads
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
                          {share.allowDownload && share.maxDownloads === null
                            ? ` · ${share.downloadCount} ${share.downloadCount === 1 ? "download" : "downloads"}`
                            : ""}
                          {share.lastAccessedAt ? ` · last ${formatDate(share.lastAccessedAt)}` : ""}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void toggleEvents(share)}
                          aria-expanded={eventsOpen}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50"
                        >
                          <Activity className="h-3.5 w-3.5" />
                          Activity
                        </button>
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
                      </div>
                    </div>

                    {eventsOpen && (
                      <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                        {eventsLoading ? (
                          <div className="flex items-center gap-2 py-2 text-xs text-slate-400">
                            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading activity…
                          </div>
                        ) : eventsError ? (
                          <p className="py-1 text-xs text-rose-600">{eventsError}</p>
                        ) : events.length === 0 ? (
                          <p className="py-1 text-xs text-slate-400">No activity recorded yet.</p>
                        ) : (
                          <ul className="max-h-56 space-y-1.5 overflow-y-auto">
                            {events.map((event) => {
                              const meta = ACTION_LABELS[event.action] ?? {
                                label: event.action,
                                className: "bg-slate-100 text-slate-600",
                              };
                              return (
                                <li
                                  key={event.id}
                                  className="flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-lg bg-white px-2.5 py-1.5 text-[11px]"
                                >
                                  <span className={`rounded-md px-1.5 py-0.5 font-medium ${meta.className}`}>
                                    {meta.label}
                                  </span>
                                  <span className="text-slate-500">{formatDateTime(event.createdAt)}</span>
                                  {event.ipAddress && (
                                    <span className="font-mono text-slate-400">{event.ipAddress}</span>
                                  )}
                                  {event.userAgent && (
                                    <span
                                      className="max-w-[14rem] truncate text-slate-400"
                                      title={event.userAgent}
                                    >
                                      {event.userAgent}
                                    </span>
                                  )}
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </div>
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
