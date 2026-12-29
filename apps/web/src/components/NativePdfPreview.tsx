"use client";

import { useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Loader2,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { getErrorMessage } from "@/lib/api";
import { localFiles } from "@/lib/localFiles";
import { btnSecondary, iconBtn } from "@/lib/styles";

/**
 * Visualizador de PDF nativo para Android: o plugin LocalFiles descarrega o
 * PDF para a cache da app e renderiza cada página com PdfRenderer; aqui
 * mostramos a página como imagem com navegação e zoom.
 */
export function NativePdfPreview({
  name,
  cacheKey,
  url,
  localUri,
  onOpenInBrowser,
}: {
  name: string;
  cacheKey: string;
  url?: string;
  localUri?: string;
  onOpenInBrowser?: () => void;
}) {
  const [pageCount, setPageCount] = useState(0);
  const [page, setPage] = useState(0);
  const [image, setImage] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [retryTick, setRetryTick] = useState(0);
  const initSeq = useRef(0);
  const renderSeq = useRef(0);

  useEffect(() => {
    let cancelled = false;
    const seq = ++initSeq.current;
    setPageCount(0);
    setPage(0);
    setImage(null);
    setZoom(1);
    setLoading(true);
    setError(null);

    const opening = localUri
      ? localFiles.openLocalPdfPreview(localUri, cacheKey)
      : url
        ? localFiles.openPdfPreview(url, cacheKey)
        : Promise.reject(new Error("No PDF source"));
    opening
      .then((count) => {
        if (cancelled || seq !== initSeq.current) return;
        if (!count || count <= 0) throw new Error("PDF has no pages");
        setPageCount(count);
      })
      .catch((err) => {
        if (cancelled || seq !== initSeq.current) return;
        setError(getErrorMessage(err));
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [url, localUri, cacheKey, retryTick]);

  useEffect(() => {
    if (pageCount <= 0) return;
    let cancelled = false;
    const seq = ++renderSeq.current;
    setLoading(true);
    setError(null);

    localFiles
      .renderPdfPage(cacheKey, page, 1500)
      .then((result) => {
        if (cancelled || seq !== renderSeq.current) return;
        if (result.pageCount > 0) setPageCount(result.pageCount);
        setImage(`data:image/jpeg;base64,${result.imageBase64}`);
      })
      .catch((err) => {
        if (cancelled || seq !== renderSeq.current) return;
        setError(getErrorMessage(err));
      })
      .finally(() => {
        if (!cancelled && seq === renderSeq.current) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [cacheKey, page, pageCount, retryTick]);

  const canPrev = !loading && page > 0;
  const canNext = !loading && pageCount > 0 && page < pageCount - 1;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs">
        <div className="flex items-center gap-1">
          <button
            type="button"
            title="Previous page"
            aria-label="Previous page"
            disabled={!canPrev}
            onClick={() => setPage((value) => Math.max(0, value - 1))}
            className={iconBtn}
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="min-w-[6.5rem] text-center font-medium text-slate-700">
            Page {pageCount ? page + 1 : "…"} / {pageCount || "…"}
          </span>
          <button
            type="button"
            title="Next page"
            aria-label="Next page"
            disabled={!canNext}
            onClick={() => setPage((value) => Math.min(pageCount - 1, value + 1))}
            className={iconBtn}
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            title="Zoom out"
            aria-label="Zoom out"
            disabled={zoom <= 0.75}
            onClick={() =>
              setZoom((value) => Math.max(0.75, Math.round((value - 0.25) * 100) / 100))
            }
            className={iconBtn}
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <span className="w-11 text-center text-slate-500">{Math.round(zoom * 100)}%</span>
          <button
            type="button"
            title="Zoom in"
            aria-label="Zoom in"
            disabled={zoom >= 3}
            onClick={() =>
              setZoom((value) => Math.min(3, Math.round((value + 0.25) * 100) / 100))
            }
            className={iconBtn}
          >
            <ZoomIn className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="max-h-[68vh] min-h-[16rem] overflow-auto rounded-xl border border-slate-200 bg-slate-100 p-2">
        {loading ? (
          <div className="flex h-64 items-center justify-center gap-2 text-sm text-slate-400">
            <Loader2 className="h-4 w-4 animate-spin" /> Rendering PDF…
          </div>
        ) : error ? (
          <div className="flex h-64 flex-col items-center justify-center gap-3 px-4 text-center">
            <p className="text-sm text-rose-600">{error}</p>
            <div className="flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => setRetryTick((tick) => tick + 1)}
                className={btnSecondary}
              >
                <RotateCcw className="h-4 w-4" /> Retry
              </button>
              {onOpenInBrowser && (
                <button type="button" onClick={onOpenInBrowser} className={btnSecondary}>
                  <ExternalLink className="h-4 w-4" /> Open in browser
                </button>
              )}
            </div>
          </div>
        ) : image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={image}
            alt={`${name} — page ${page + 1}`}
            className="mx-auto block h-auto rounded-lg bg-white shadow-sm"
            style={{ width: `${zoom * 100}%` }}
          />
        ) : null}
      </div>

      {onOpenInBrowser && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onOpenInBrowser}
            className={`${btnSecondary} px-3 py-1.5 text-xs`}
          >
            <ExternalLink className="h-3.5 w-3.5" /> Open in browser
          </button>
        </div>
      )}
    </div>
  );
}
