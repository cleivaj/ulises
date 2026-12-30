"use client";

import { Download, FileQuestion, Loader2, Share } from "lucide-react";
import { useEffect, useState } from "react";
import type { FileEntryDTO, PreviewUrlDTO } from "@ulises/shared";
import { apiFetch, apiFetchText, getErrorMessage } from "@/lib/api";
import { formatBytes } from "@/lib/format";
import { isNativePlatform, isTauriPlatform, openPreviewUrl } from "@/lib/platform";
import { btnPrimary, btnSecondary } from "@/lib/styles";
import { Modal } from "./Modal";
import { NativePdfPreview } from "./NativePdfPreview";

type PreviewKind = "image" | "video" | "audio" | "pdf" | "text" | "other";

const TEXT_EXTENSIONS = new Set([
  "txt", "md", "markdown", "csv", "tsv", "json", "xml", "yml", "yaml", "log",
  "js", "mjs", "cjs", "ts", "tsx", "jsx", "html", "htm", "css", "scss",
  "py", "rs", "go", "java", "kt", "c", "h", "cpp", "sh", "bash", "sql", "ini", "toml", "conf",
]);

const MAX_TEXT_PREVIEW_CHARS = 200_000;

function classify(file: FileEntryDTO): PreviewKind {
  const mime = (file.mimeType ?? "").toLowerCase();
  const ext = file.name.includes(".") ? file.name.split(".").pop()!.toLowerCase() : "";
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("audio/")) return "audio";
  if (mime === "application/pdf" || ext === "pdf") return "pdf";
  if (
    mime.startsWith("text/") ||
    mime === "application/json" ||
    mime === "application/xml" ||
    mime.endsWith("+json") ||
    TEXT_EXTENSIONS.has(ext)
  ) {
    return "text";
  }
  return "other";
}

export function PreviewModal({
  file,
  onClose,
  onDownload,
  onShare,
}: {
  file: FileEntryDTO | null;
  onClose: () => void;
  onDownload: (file: FileEntryDTO) => void;
  onShare?: (file: FileEntryDTO) => void;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState<string | null>(null);
  const [textError, setTextError] = useState<string | null>(null);
  const [textLoading, setTextLoading] = useState(false);
  const [native, setNative] = useState(false);

  useEffect(() => {
    setNative(isNativePlatform() || isTauriPlatform());
  }, []);

  const kind: PreviewKind = file ? classify(file) : "other";

  const openFreshPdfInBrowser = async () => {
    if (!file) return;
    try {
      const data = await apiFetch<PreviewUrlDTO>(`/files/${file.id}/preview`);
      await openPreviewUrl(data.url);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  useEffect(() => {
    if (!file) {
      setUrl(null);
      setError(null);
      setText(null);
      setTextError(null);
      return;
    }

    let cancelled = false;
    setUrl(null);
    setError(null);
    setText(null);
    setTextError(null);
    setLoading(true);

    apiFetch<PreviewUrlDTO>(`/files/${file.id}/preview`)
      .then(async (data) => {
        if (cancelled) return;
        setUrl(data.url);

        if (classify(file) === "text") {
          setTextLoading(true);
          try {
            const raw = await apiFetchText(`/files/${file.id}/content`);
            if (cancelled) return;
            setText(raw.length > MAX_TEXT_PREVIEW_CHARS ? raw.slice(0, MAX_TEXT_PREVIEW_CHARS) : raw);
          } catch (err) {
            if (!cancelled) {
              setTextError(
                err instanceof Error
                  ? `Could not load the text preview (${err.message}). You can still download the file.`
                  : "Could not load the text preview.",
              );
            }
          } finally {
            if (!cancelled) setTextLoading(false);
          }
        }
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
    <Modal open={!!file} title={`Preview · ${file?.name ?? ""}`} onClose={onClose} maxWidth="max-w-4xl">
      {loading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin" /> Preparing preview…
        </div>
      ) : error ? (
        <div className="flex flex-col items-center gap-3 py-12 text-center">
          <p className="text-sm text-rose-600">{error}</p>
          {file && (
            <button type="button" onClick={() => onDownload(file)} className={btnPrimary}>
              <Download className="h-4 w-4" /> Download instead
            </button>
          )}
        </div>
      ) : url && file ? (
        <div>
          <div className="flex min-h-[10rem] items-center justify-center rounded-xl bg-slate-50 p-1.5 sm:min-h-[12rem] sm:p-2">
            {kind === "image" && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={url}
                alt={file.name}
                className="max-h-[52dvh] max-w-full rounded-lg object-contain sm:max-h-[68vh]"
              />
            )}
            {kind === "video" && (
              <video
                src={url}
                controls
                className="max-h-[52dvh] w-full rounded-lg bg-black sm:max-h-[68vh]"
              >
                Your browser cannot play this video.
              </video>
            )}
            {kind === "audio" && (
              <div className="w-full px-4 py-10">
                <audio src={url} controls className="w-full">
                  Your browser cannot play this audio.
                </audio>
              </div>
            )}
            {kind === "pdf" &&
              (native ? (
                <NativePdfPreview
                  name={file.name}
                  cacheKey={`${file.id}-v${file.version}`}
                  url={url}
                  onOpenInBrowser={() => void openFreshPdfInBrowser()}
                />
              ) : (
                <iframe
                  src={url}
                  title={file.name}
                  className="h-[52dvh] w-full rounded-lg border border-slate-200 bg-white sm:h-[68vh]"
                />
              ))}
            {kind === "text" &&
              (textLoading ? (
                <div className="flex items-center gap-2 py-12 text-sm text-slate-400">
                  <Loader2 className="h-4 w-4 animate-spin" /> Loading text…
                </div>
              ) : textError ? (
                <p className="max-w-md px-4 py-10 text-center text-sm text-slate-500">{textError}</p>
              ) : (
                <pre className="max-h-[52dvh] w-full overflow-auto rounded-lg bg-slate-950 p-4 text-left text-xs leading-relaxed text-slate-100 sm:max-h-[68vh]">
                  <code>{text ?? ""}</code>
                </pre>
              ))}
            {kind === "other" && (
              <div className="flex flex-col items-center gap-2 px-6 py-14 text-center">
                <FileQuestion className="h-10 w-10 text-slate-300" />
                <p className="text-sm font-medium text-slate-700">
                  Preview is not available for this file type
                </p>
                <p className="text-xs text-slate-400">
                  {formatBytes(file.size)}
                  {file.mimeType ? ` · ${file.mimeType}` : ""}
                </p>
              </div>
            )}
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 sm:mt-4 sm:gap-3">
            <p className="min-w-0 truncate text-xs text-slate-500">
              {formatBytes(file.size)}
              {file.mimeType ? ` · ${file.mimeType}` : ""}
              {kind === "text" && text && text.length >= MAX_TEXT_PREVIEW_CHARS
                ? " · preview truncated"
                : ""}
            </p>
            <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:justify-end">
              {onShare && (
                <button
                  type="button"
                  onClick={() => onShare(file)}
                  className={btnSecondary}
                >
                  <Share className="h-4 w-4" /> Share to apps
                </button>
              )}
              <button type="button" onClick={() => onDownload(file)} className={btnPrimary}>
                <Download className="h-4 w-4" /> Download
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}
