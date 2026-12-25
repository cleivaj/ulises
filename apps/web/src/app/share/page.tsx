"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  AlertCircle,
  ChevronRight,
  Cloud,
  Download,
  Folder,
  Loader2,
  Lock,
  ShieldCheck,
} from "lucide-react";
import type {
  DownloadUrlDTO,
  ShareContentDTO,
  ShareEntryDTO,
  ShareMetaDTO,
  UnlockShareResponseDTO,
} from "@ulises/shared";
import { FileTypeIcon } from "@/components/FileTypeIcon";
import { API_URL, ApiError, apiFetch, getErrorMessage } from "@/lib/api";
import { parseContentDispositionFilename, triggerBlobDownload } from "@/lib/download";
import { formatBytes, formatDate } from "@/lib/format";
import { btnPrimary, btnSecondary, inputClass, labelClass } from "@/lib/styles";

type Phase = "loading" | "unlock" | "password" | "content" | "error";

export default function SharePage() {
  const [token, setToken] = useState("");
  const [tokenChecked, setTokenChecked] = useState(false);

  const [phase, setPhase] = useState<Phase>("loading");
  const [meta, setMeta] = useState<ShareMetaDTO | null>(null);
  const [fatalError, setFatalError] = useState<string | null>(null);

  const [password, setPassword] = useState("");
  const [unlocking, setUnlocking] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);

  const [parentId, setParentId] = useState<string | null>(null);
  const [content, setContent] = useState<ShareContentDTO | null>(null);
  const [contentLoading, setContentLoading] = useState(false);
  const [contentError, setContentError] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [zipLoading, setZipLoading] = useState(false);

  const retriedRef = useRef(false);

  useEffect(() => {
    const raw = new URLSearchParams(window.location.search).get("t") ?? "";
    setToken(raw.trim());
    setTokenChecked(true);
  }, []);

  // 1. Metadados públicos do link.
  useEffect(() => {
    if (!tokenChecked) return;
    if (!token) {
      setPhase("error");
      setFatalError("This share link is missing its token.");
      return;
    }
    let cancelled = false;
    setPhase("loading");
    setFatalError(null);
    setMeta(null);
    setAccessToken(null);
    setContent(null);
    setParentId(null);
    setPassword("");
    setAuthError(null);
    retriedRef.current = false;

    apiFetch<ShareMetaDTO>(`/public/shares/${encodeURIComponent(token)}`, {
      auth: false,
      workspace: false,
    })
      .then((data) => {
        if (cancelled) return;
        setMeta(data);
        setPhase(data.requiresPassword ? "password" : "unlock");
      })
      .catch((err) => {
        if (cancelled) return;
        setPhase("error");
        setFatalError(getErrorMessage(err));
      });
    return () => {
      cancelled = true;
    };
  }, [tokenChecked, token]);

  // 2. Links sem password: desbloqueia automaticamente.
  useEffect(() => {
    if (phase !== "unlock" || !token) return;
    let cancelled = false;
    setUnlocking(true);
    setAuthError(null);
    apiFetch<UnlockShareResponseDTO>(`/public/shares/${encodeURIComponent(token)}/unlock`, {
      method: "POST",
      body: {},
      auth: false,
      workspace: false,
    })
      .then((res) => {
        if (cancelled) return;
        setAccessToken(res.accessToken);
        setPhase("content");
      })
      .catch((err) => {
        if (cancelled) return;
        setPhase("password");
        setAuthError(getErrorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setUnlocking(false);
      });
    return () => {
      cancelled = true;
    };
  }, [phase, token]);

  // 3. Conteúdo (listagem da pasta ou URL do ficheiro), por pasta atual.
  useEffect(() => {
    if (phase !== "content" || !accessToken || !token) return;
    let cancelled = false;
    setContentLoading(true);
    setContentError(null);
    const qs = parentId ? `?parentId=${encodeURIComponent(parentId)}` : "";
    apiFetch<ShareContentDTO>(
      `/public/shares/${encodeURIComponent(token)}/content${qs}`,
      { auth: false, workspace: false, headers: { "X-Share-Token": accessToken } },
    )
      .then((data) => {
        if (!cancelled) setContent(data);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 401) {
          setAccessToken(null);
          if (meta?.requiresPassword) {
            setPhase("password");
            setAuthError("Your access expired. Enter the password again.");
          } else if (!retriedRef.current) {
            retriedRef.current = true;
            setPhase("unlock");
          } else {
            setPhase("error");
            setFatalError("Could not open this share. Please reload the page.");
          }
        } else {
          setContentError(getErrorMessage(err));
        }
      })
      .finally(() => {
        if (!cancelled) setContentLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [phase, accessToken, token, parentId, meta?.requiresPassword]);

  const allowDownload = content
    ? content.allowDownload
    : meta
      ? meta.allowDownload
      : true;
  const downloadsRemaining = content
    ? content.downloadsRemaining
    : meta
      ? meta.downloadsRemaining
      : null;
  const downloadsBlocked = !allowDownload || downloadsRemaining === 0;

  const applyRemaining = (remaining: number | null) => {
    setMeta((prev) => (prev ? { ...prev, downloadsRemaining: remaining } : prev));
    setContent((prev) => (prev ? { ...prev, downloadsRemaining: remaining } : prev));
  };

  const applyAllowDownload = (value: boolean) => {
    setMeta((prev) => (prev ? { ...prev, allowDownload: value } : prev));
    setContent((prev) => (prev ? { ...prev, allowDownload: value } : prev));
  };

  const applyDownloadError = (err: unknown) => {
    if (err instanceof ApiError) {
      if (err.errorCode === "SHARE_DOWNLOAD_LIMIT_REACHED") applyRemaining(0);
      if (err.errorCode === "SHARE_DOWNLOAD_DISABLED") applyAllowDownload(false);
    }
  };

  const submitPassword = async (event: FormEvent) => {
    event.preventDefault();
    if (!token) return;
    setUnlocking(true);
    setAuthError(null);
    try {
      const res = await apiFetch<UnlockShareResponseDTO>(
        `/public/shares/${encodeURIComponent(token)}/unlock`,
        { method: "POST", body: { password }, auth: false, workspace: false },
      );
      setPassword("");
      retriedRef.current = false;
      setAccessToken(res.accessToken);
      setPhase("content");
    } catch (err) {
      setAuthError(getErrorMessage(err));
    } finally {
      setUnlocking(false);
    }
  };

  const downloadEntry = async (entryId?: string) => {
    if (!token || !accessToken) return;
    setDownloadingId(entryId ?? "__root__");
    setContentError(null);
    try {
      const qs = entryId ? `?entryId=${encodeURIComponent(entryId)}` : "";
      const data = await apiFetch<DownloadUrlDTO>(
        `/public/shares/${encodeURIComponent(token)}/download${qs}`,
        { auth: false, workspace: false, headers: { "X-Share-Token": accessToken } },
      );
      const anchor = document.createElement("a");
      anchor.href = data.url;
      anchor.download = data.fileName;
      anchor.rel = "noopener";
      anchor.style.display = "none";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      if (downloadsRemaining !== null) {
        applyRemaining(Math.max(0, downloadsRemaining - 1));
      }
    } catch (err) {
      applyDownloadError(err);
      setContentError(getErrorMessage(err));
    } finally {
      setDownloadingId(null);
    }
  };

  const downloadZip = async (entryId?: string) => {
    if (!token || !accessToken) return;
    setZipLoading(true);
    setContentError(null);
    try {
      const qs = entryId ? `?entryId=${encodeURIComponent(entryId)}` : "";
      const res = await fetch(
        `${API_URL}/public/shares/${encodeURIComponent(token)}/zip${qs}`,
        { headers: { "X-Share-Token": accessToken } },
      );
      if (!res.ok) {
        let message = `Download failed (${res.status})`;
        try {
          const json = (await res.json()) as { message?: string };
          if (json?.message) message = json.message;
        } catch {
          // resposta não-JSON
        }
        throw new Error(message);
      }
      const blob = await res.blob();
      const fileName =
        parseContentDispositionFilename(res.headers.get("content-disposition")) ?? "share.zip";
      triggerBlobDownload(blob, fileName);
      if (downloadsRemaining !== null) {
        applyRemaining(Math.max(0, downloadsRemaining - 1));
      }
    } catch (err) {
      applyDownloadError(err);
      setContentError(getErrorMessage(err));
    } finally {
      setZipLoading(false);
    }
  };

  const openFolder = (folderId: string | null) => {
    setParentId(folderId);
  };

  const expiryLabel = meta?.expiresAt
    ? `Link expires on ${formatDate(meta.expiresAt)}`
    : "This link does not expire";

  return (
    <div className="relative min-h-dvh overflow-hidden bg-slate-950 px-4 py-6 text-slate-900 sm:px-6">
      <div
        className="pointer-events-none absolute inset-0 opacity-80"
        style={{
          background:
            "radial-gradient(700px 450px at 12% 0%, rgba(99,102,241,0.45), transparent 62%), radial-gradient(600px 420px at 92% 100%, rgba(14,165,233,0.35), transparent 60%)",
        }}
      />

      <div className="relative mx-auto flex min-h-[calc(100dvh-3rem)] w-full max-w-2xl flex-col">
        <header className="flex items-center justify-between text-white">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-400 to-sky-400 text-slate-950">
              <Cloud className="h-5 w-5" />
            </div>
            <div>
              <p className="text-base font-semibold tracking-tight">Ulises</p>
              <p className="text-[11px] text-slate-400">Shared with you</p>
            </div>
          </div>
          <span className="hidden items-center gap-1.5 text-xs text-slate-400 sm:flex">
            <ShieldCheck className="h-3.5 w-3.5" /> Secure link
          </span>
        </header>

        <main className="mt-6 flex flex-1 items-start justify-center">
          <div className="w-full rounded-3xl bg-white p-5 shadow-2xl ring-1 ring-white/10 sm:p-7">
            {phase === "loading" && (
              <div className="flex flex-col items-center gap-3 py-16 text-sm text-slate-400">
                <Loader2 className="h-6 w-6 animate-spin text-indigo-500" />
                Opening shared {meta?.kind === "FOLDER" ? "folder" : "file"}…
              </div>
            )}

            {phase === "error" && (
              <div className="flex flex-col items-center gap-3 py-12 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-50 text-rose-500">
                  <AlertCircle className="h-7 w-7" />
                </div>
                <h1 className="text-lg font-semibold text-slate-900">Link unavailable</h1>
                <p className="max-w-sm text-sm leading-relaxed text-slate-500">{fatalError}</p>
              </div>
            )}

            {phase === "unlock" && (
              <div className="flex flex-col items-center gap-3 py-16 text-sm text-slate-400">
                <Loader2 className="h-6 w-6 animate-spin text-indigo-500" />
                Preparing your download…
              </div>
            )}

            {phase === "password" && meta && (
              <div className="mx-auto max-w-sm py-4">
                <div className="flex flex-col items-center gap-3 text-center">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
                    <Lock className="h-7 w-7" />
                  </div>
                  <div>
                    <h1
                      className="max-w-full break-words text-lg font-semibold text-slate-900"
                      title={meta.name}
                    >
                      {meta.name}
                    </h1>
                    <p className="mt-1 text-sm text-slate-500">
                      {meta.kind === "FOLDER" ? "Password-protected folder" : "Password-protected file"} ·{" "}
                      {meta.kind === "FOLDER" ? "multiple files" : formatBytes(meta.size)}
                    </p>
                  </div>
                </div>

                <form onSubmit={submitPassword} className="mt-6 space-y-3">
                  <div>
                    <label htmlFor="share-password" className={labelClass}>
                      Password
                    </label>
                    <input
                      id="share-password"
                      type="password"
                      autoComplete="off"
                      autoFocus
                      required
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      placeholder="Enter the password shared with you"
                      className={inputClass}
                    />
                  </div>

                  {authError && (
                    <p
                      role="alert"
                      className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700"
                    >
                      {authError}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={unlocking || !password}
                    className={`${btnPrimary} w-full py-2.5`}
                  >
                    {unlocking ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Lock className="h-4 w-4" />
                    )}
                    Unlock
                  </button>
                </form>
                <p className="mt-4 text-center text-xs text-slate-400">{expiryLabel}</p>
              </div>
            )}

            {phase === "content" && (
              <div>
                {contentError && (
                  <div
                    role="alert"
                    className="mb-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span className="min-w-0 flex-1 break-words">{contentError}</span>
                  </div>
                )}

                {!content && contentLoading ? (
                  <div className="flex flex-col items-center gap-3 py-16 text-sm text-slate-400">
                    <Loader2 className="h-6 w-6 animate-spin text-indigo-500" />
                    Loading shared content…
                  </div>
                ) : content?.kind === "FILE" ? (
                  <div className="flex flex-col items-center gap-4 py-6 text-center">
                    <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-slate-100 text-3xl">
                      <FileTypeIcon item={content} size={32} />
                    </div>
                    <div className="min-w-0 max-w-full">
                      <h1 className="break-words text-lg font-semibold text-slate-900">
                        {content.name}
                      </h1>
                      <p className="mt-1 text-sm text-slate-500">
                        {formatBytes(content.size)}
                        {content.mimeType ? ` · ${content.mimeType}` : ""}
                      </p>
                    </div>
                    {downloadsBlocked ? (
                      <div className="mt-2 max-w-md rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                        {!allowDownload
                          ? "Downloads are disabled for this link. Ask the owner for a new link with downloads enabled."
                          : "This link reached its download limit."}
                      </div>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => void downloadEntry()}
                          disabled={downloadingId !== null}
                          className={`${btnPrimary} mt-2 px-6 py-2.5`}
                        >
                          {downloadingId !== null ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Download className="h-4 w-4" />
                          )}
                          Download file
                        </button>
                        {downloadsRemaining !== null && (
                          <p className="text-xs font-medium text-slate-500">
                            {downloadsRemaining}{" "}
                            {downloadsRemaining === 1 ? "download" : "downloads"} remaining
                          </p>
                        )}
                      </>
                    )}
                    <p className="mt-1 text-xs text-slate-400">{expiryLabel}</p>
                  </div>
                ) : content?.kind === "FOLDER" ? (
                  <div>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h1 className="flex items-center gap-2 break-words text-lg font-semibold text-slate-900">
                          <Folder
                            className="h-5 w-5 shrink-0 text-amber-500"
                            fill="currentColor"
                            fillOpacity={0.16}
                          />
                          {content.name}
                        </h1>
                        <p className="mt-1 text-xs text-slate-500">
                          {content.entries?.length ?? 0}{" "}
                          {content.entries?.length === 1 ? "item" : "items"} ·{" "}
                          {!allowDownload
                            ? "view only"
                            : downloadsRemaining === null
                              ? "unlimited downloads"
                              : `${downloadsRemaining} ${
                                  downloadsRemaining === 1 ? "download" : "downloads"
                                } remaining`}{" "}
                          · {expiryLabel.toLowerCase()}
                        </p>
                      </div>
                      {!downloadsBlocked && (
                        <button
                          type="button"
                          onClick={() =>
                            void downloadZip(
                              content.breadcrumbs && content.breadcrumbs.length > 1
                                ? content.currentFolderId ?? undefined
                                : undefined,
                            )
                          }
                          disabled={zipLoading}
                          className={btnSecondary}
                        >
                          {zipLoading ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Download className="h-4 w-4" />
                          )}
                          Download ZIP
                        </button>
                      )}
                    </div>

                    {downloadsBlocked && (
                      <div
                        role="status"
                        className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-800"
                      >
                        {!allowDownload
                          ? "This link is view only: downloads and ZIP archives are disabled."
                          : "This link reached its download limit. You can still browse the folder."}
                      </div>
                    )}

                    <nav
                      aria-label="Breadcrumb"
                      className="mt-4 flex flex-wrap items-center gap-1 rounded-xl bg-slate-50 px-2.5 py-2 text-sm"
                    >
                      {(content.breadcrumbs ?? []).map((crumb, index, all) => {
                        const isLast = index === all.length - 1;
                        return (
                          <div key={crumb.id ?? "root"} className="flex items-center gap-1">
                            {index > 0 && <ChevronRight className="h-3.5 w-3.5 text-slate-300" />}
                            <button
                              type="button"
                              disabled={isLast}
                              onClick={() => openFolder(crumb.id)}
                              className={`rounded-lg px-2 py-1 transition ${
                                isLast
                                  ? "font-medium text-slate-800"
                                  : "text-slate-500 hover:bg-white hover:text-slate-800"
                              }`}
                            >
                              {crumb.name}
                            </button>
                          </div>
                        );
                      })}
                    </nav>

                    <div
                      className={`mt-3 overflow-hidden rounded-2xl border border-slate-200 transition-opacity ${
                        contentLoading ? "opacity-60" : ""
                      }`}
                    >
                      {(content.entries ?? []).length === 0 ? (
                        <div className="flex flex-col items-center gap-2 px-6 py-12 text-center text-sm text-slate-400">
                          <Folder className="h-7 w-7 text-slate-300" />
                          This folder is empty
                        </div>
                      ) : (
                        <ul className="divide-y divide-slate-100">
                          {(content.entries ?? []).map((entry: ShareEntryDTO) => {
                            const isFolder = entry.kind === "FOLDER";
                            const busy = downloadingId === entry.id;
                            return (
                              <li
                                key={entry.id}
                                className="flex items-center gap-3 px-3.5 py-2.5 transition hover:bg-slate-50/80"
                              >
                                <button
                                  type="button"
                                  disabled={!isFolder && downloadsBlocked}
                                  onClick={() =>
                                    isFolder ? openFolder(entry.id) : void downloadEntry(entry.id)
                                  }
                                  title={
                                    !isFolder && downloadsBlocked
                                      ? "Downloads are disabled for this link"
                                      : undefined
                                  }
                                  className="flex min-w-0 flex-1 items-center gap-3 text-left disabled:cursor-default disabled:opacity-70"
                                >
                                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100/80">
                                    <FileTypeIcon item={entry} size={18} />
                                  </span>
                                  <span className="min-w-0">
                                    <span className="block truncate text-sm font-medium text-slate-800">
                                      {entry.name}
                                    </span>
                                    <span className="mt-0.5 block text-[11px] text-slate-400">
                                      {isFolder ? "Folder" : formatBytes(entry.size)}
                                    </span>
                                  </span>
                                </button>
                                {!downloadsBlocked && isFolder && (
                                  <button
                                    type="button"
                                    onClick={() => void downloadZip(entry.id)}
                                    disabled={zipLoading}
                                    title={`Download “${entry.name}” as ZIP`}
                                    aria-label={`Download ${entry.name} as ZIP`}
                                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
                                  >
                                    {zipLoading ? (
                                      <Loader2 className="h-4 w-4 animate-spin" />
                                    ) : (
                                      <Download className="h-4 w-4" />
                                    )}
                                  </button>
                                )}
                                {!downloadsBlocked && !isFolder && (
                                  <button
                                    type="button"
                                    onClick={() => void downloadEntry(entry.id)}
                                    disabled={busy}
                                    title={`Download “${entry.name}”`}
                                    aria-label={`Download ${entry.name}`}
                                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
                                  >
                                    {busy ? (
                                      <Loader2 className="h-4 w-4 animate-spin" />
                                    ) : (
                                      <Download className="h-4 w-4" />
                                    )}
                                  </button>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </div>
                  </div>
                ) : null}
              </div>
            )}
          </div>
        </main>

        <footer className="mt-6 text-center text-xs text-slate-500">
          Shared via Ulises · powered by Olimpo · stored on Ítaca
        </footer>
      </div>
    </div>
  );
}
